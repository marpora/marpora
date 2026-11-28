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
