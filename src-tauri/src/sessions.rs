//! Live classroom records: one JSON file per session, kept beside the deck in
//! `.marpora/sessions/` so feedback travels with the Markdown it describes.

use super::{require_grant, Documents};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

const MAX_RECORD: usize = 8 * 1024 * 1024;

fn valid_stamp(stamp: &str) -> bool {
    // 20261201-143000Z
    let bytes = stamp.as_bytes();
    bytes.len() == 16
        && bytes[..8].iter().all(u8::is_ascii_digit)
        && bytes[8] == b'-'
        && bytes[9..15].iter().all(u8::is_ascii_digit)
        && bytes[15] == b'Z'
}

/// A directory that must be real (not a symlink) and stay where it is.
fn real_directory(path: &Path) -> Result<(), String> {
    if !path.exists() {
        fs::create_dir(path).map_err(|e| e.to_string())?;
    }
    let meta = path.symlink_metadata().map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink()
        || !meta.is_dir()
        || path.canonicalize().map_err(|e| e.to_string())? != path
    {
        return Err("MAR_PORA:sessionFolder".into());
    }
    Ok(())
}

pub fn store(document: &Path, stamp: &str, content: &str) -> Result<String, String> {
    if !valid_stamp(stamp) || content.len() > MAX_RECORD {
        return Err("MAR_PORA:liveRecordFailed".into());
    }
    serde_json::from_str::<serde_json::Value>(content)
        .map_err(|_| "MAR_PORA:liveRecordFailed".to_string())?;
    let parent = document
        .parent()
        .ok_or("MAR_PORA:badDirectory")?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let state = parent.join(".marpora");
    real_directory(&state)?;
    let directory = state.join("sessions");
    real_directory(&directory)?;
    let stem: String = document
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "presentation".into())
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':'))
        .take(80)
        .collect();
    let mut temporary = tempfile::Builder::new()
        .prefix(".session-")
        .suffix(".tmp")
        .tempfile_in(&directory)
        .map_err(|e| e.to_string())?;
    temporary
        .write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    // Never replace an earlier record; number a second save of the same minute.
    for attempt in 1..100 {
        let name = if attempt == 1 {
            format!("{stem}-{stamp}.json")
        } else {
            format!("{stem}-{stamp}-{attempt}.json")
        };
        let target: PathBuf = directory.join(&name);
        match temporary.persist_noclobber(&target) {
            Ok(_) => return Ok(format!(".marpora/sessions/{name}")),
            Err(error) if error.error.kind() == std::io::ErrorKind::AlreadyExists => {
                temporary = error.file
            }
            Err(error) => return Err(error.error.to_string()),
        }
    }
    Err("MAR_PORA:liveRecordFailed".into())
}

#[tauri::command]
pub async fn save_session_record(
    documents: tauri::State<'_, Documents>,
    document_path: String,
    stamp: String,
    content: String,
) -> Result<String, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let document = require_grant(&documents, Path::new(&document_path))?;
        store(&document, &stamp, &content)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_records_beside_the_deck_without_overwriting() {
        let folder = tempfile::tempdir().unwrap();
        let deck = folder.path().join("week 3.md");
        fs::write(&deck, "---\nmarp: true\n---\n").unwrap();
        let first = store(&deck, "20261201-143000Z", "{\"version\":1}").unwrap();
        let second = store(&deck, "20261201-143000Z", "{\"version\":1}").unwrap();
        assert_eq!(first, ".marpora/sessions/week 3-20261201-143000Z.json");
        assert_eq!(second, ".marpora/sessions/week 3-20261201-143000Z-2.json");
        assert!(folder.path().join(&first).is_file());
        assert!(store(&deck, "bad", "{}").is_err());
        assert!(store(&deck, "20261201-143000Z", "not json").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_symlinked_sessions_folder() {
        let folder = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let deck = folder.path().join("deck.md");
        fs::write(&deck, "x").unwrap();
        fs::create_dir(folder.path().join(".marpora")).unwrap();
        std::os::unix::fs::symlink(elsewhere.path(), folder.path().join(".marpora/sessions"))
            .unwrap();
        assert!(store(&deck, "20261201-143000Z", "{}").is_err());
    }
}
