//! Platform-neutral update orchestration. Tauri owns OS-specific installation.
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::Emitter;
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Updates {
    pending: Mutex<Pending>,
    busy: AtomicBool,
}
#[derive(Default)]
struct Pending {
    update: Option<Update>,
    bytes: Option<Vec<u8>>,
}
struct Operation<'a>(&'a AtomicBool);
impl Drop for Operation<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}
impl Updates {
    fn operation(&self) -> Result<Operation<'_>, String> {
        self.busy
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .map_err(|_| "MAR_PORA:updateBusy".to_string())?;
        Ok(Operation(&self.busy))
    }
}
fn main_only(label: &str) -> Result<(), String> {
    if label != "main" {
        return Err("MAR_PORA:updatePermission".into());
    }
    Ok(())
}
fn supported() -> bool {
    !cfg!(debug_assertions)
        && (!cfg!(target_os = "linux") || std::env::var_os("APPIMAGE").is_some())
}
fn allowed(window: &tauri::WebviewWindow) -> Result<(), String> {
    main_only(window.label())?;
    if !supported() {
        return Err("MAR_PORA:updateUnsupported".into());
    }
    Ok(())
}
#[derive(Serialize)]
pub struct Status {
    supported: bool,
    version: &'static str,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Available {
    version: String,
    current_version: String,
    notes: String,
}
#[derive(Clone, Serialize)]
pub struct Progress {
    downloaded: u64,
    total: Option<u64>,
    verifying: bool,
}
#[tauri::command]
pub fn updater_status(window: tauri::WebviewWindow) -> Result<Status, String> {
    main_only(window.label())?;
    Ok(Status {
        supported: supported(),
        version: env!("CARGO_PKG_VERSION"),
    })
}
#[tauri::command]
pub async fn check_update(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    updates: tauri::State<'_, Updates>,
) -> Result<Option<Available>, String> {
    allowed(&window)?;
    let _operation = updates.operation()?;
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let found = updater.check().await.map_err(|e| e.to_string())?;
    let info = found.as_ref().map(|u| Available {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *updates.pending.lock().map_err(|e| e.to_string())? = Pending {
        update: found,
        bytes: None,
    };
    Ok(info)
}
#[tauri::command]
pub async fn download_update(
    window: tauri::WebviewWindow,
    updates: tauri::State<'_, Updates>,
) -> Result<(), String> {
    allowed(&window)?;
    let _operation = updates.operation()?;
    let update = updates
        .pending
        .lock()
        .map_err(|e| e.to_string())?
        .update
        .clone()
        .ok_or("MAR_PORA:noUpdate")?;
    let mut downloaded = 0;
    let progress_window = window.clone();
    let bytes = update
        .download(
            |length, total| {
                downloaded += length as u64;
                let _ = progress_window.emit(
                    "update-progress",
                    Progress {
                        downloaded,
                        total,
                        verifying: false,
                    },
                );
            },
            || {
                let _ = window.emit(
                    "update-progress",
                    Progress {
                        downloaded: 0,
                        total: None,
                        verifying: true,
                    },
                );
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    // download() has verified the package signature and signed version before this point.
    updates.pending.lock().map_err(|e| e.to_string())?.bytes = Some(bytes);
    Ok(())
}
#[tauri::command]
pub async fn install_update(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    updates: tauri::State<'_, Updates>,
) -> Result<(), String> {
    allowed(&window)?;
    let _operation = updates.operation()?;
    let (update, bytes) = {
        let mut pending = updates.pending.lock().map_err(|e| e.to_string())?;
        let update = pending.update.clone().ok_or("MAR_PORA:noUpdate")?;
        let bytes = pending.bytes.take().ok_or("MAR_PORA:updateNotDownloaded")?;
        (update, bytes)
    };
    tauri::async_runtime::spawn_blocking(move || update.install(&bytes))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    app.restart();
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn audience_windows_cannot_check_download_or_install_updates() {
        assert!(main_only("main").is_ok());
        assert!(main_only("audience").is_err());
        assert!(main_only("audience-123").is_err());
    }
    #[test]
    fn overlapping_update_operations_are_rejected_and_errors_release_the_lock() {
        let state = Updates::default();
        let first = state.operation().unwrap();
        assert!(state.operation().is_err());
        drop(first);
        assert!(state.operation().is_ok());
    }
}

#[cfg(test)]
mod transport_tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };

    #[test]
    fn native_updater_downloads_signed_bytes_and_rejects_tampering_and_version_substitution() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/updater/signed.json")).unwrap();
        let bytes = STANDARD
            .decode(fixture["artifact"].as_str().unwrap())
            .unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let manifest = serde_json::json!({"version":fixture["version"],"platforms":{"test-platform":{"signature":fixture["signature"],"url":format!("http://{address}/package")}}}).to_string();
        let payload = bytes.clone();
        let server = std::thread::spawn(move || {
            for body in [manifest.into_bytes(), payload] {
                let (mut stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(10)))
                    .unwrap();
                let mut request = [0; 8192];
                stream.read(&mut request).unwrap();
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                )
                .unwrap();
                stream.write_all(&body).unwrap();
            }
        });
        let mut context = tauri::test::mock_context(tauri::test::noop_assets());
        // HTTP is restricted to this loopback-only test. Production config requires HTTPS.
        context.config_mut().plugins.0.insert(
            "updater".into(),
            serde_json::json!({
                "pubkey":fixture["pubkey"],"endpoints":[format!("http://{address}/latest.json")],
                "dangerousInsecureTransportProtocol":true,"requireSignedVersion":true
            }),
        );
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(context)
            .unwrap();
        tauri::async_runtime::block_on(async {
            let updater = app
                .updater_builder()
                .target("test-platform")
                .timeout(Duration::from_secs(10))
                .build()
                .unwrap();
            let mut update = updater.check().await.unwrap().unwrap();
            assert_eq!(update.version, "9.9.9");
            let downloaded = update.download(|_, _| {}, || {}).await.unwrap();
            assert_eq!(downloaded, bytes);
            assert!(update.verify(b"tampered").is_err());
            update.version = "9.9.10".into();
            assert!(update.verify(&bytes).is_err());
        });
        server.join().unwrap();
    }
}
