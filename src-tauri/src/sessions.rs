//! Live classroom records: one JSON file per session, kept beside the deck in
//! `.marpora/sessions/` so feedback travels with the Markdown it describes.

use super::{require_grant, Documents};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri_plugin_dialog::DialogExt;

const MAX_RECORD: usize = 8 * 1024 * 1024;
const MAX_LISTED: usize = 500;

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

/// The Marpora Cloud course a folder's session records belong to, kept in
/// `.marpora/course.json` so the choice travels with the decks (and git).
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct CourseLink {
    pub course: String,
    pub name: String,
}

fn valid_course(link: &CourseLink) -> bool {
    let id = link.course.as_bytes();
    id.len() == 18
        && id.starts_with(b"c-")
        && id[2..]
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && !link.name.trim().is_empty()
        && link.name.chars().count() <= 120
}

fn state_folder(document: &Path) -> Result<PathBuf, String> {
    Ok(document
        .parent()
        .ok_or("MAR_PORA:badDirectory")?
        .canonicalize()
        .map_err(|e| e.to_string())?
        .join(".marpora"))
}

/// A regular file (not a symlink) no larger than `limit`.
fn small_file(path: &Path, limit: usize) -> bool {
    path.symlink_metadata()
        .map(|meta| meta.file_type().is_file() && meta.len() as usize <= limit)
        .unwrap_or(false)
}

pub fn read_link(document: &Path) -> Result<Option<CourseLink>, String> {
    let state = state_folder(document)?;
    let path = state.join("course.json");
    if state
        .symlink_metadata()
        .map(|m| !m.is_dir())
        .unwrap_or(true)
        || !small_file(&path, 4096)
    {
        return Ok(None);
    }
    let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    // A damaged or hand-edited link is treated as no link; the app asks again.
    Ok(serde_json::from_str::<CourseLink>(&text)
        .ok()
        .filter(valid_course))
}

pub fn write_link(document: &Path, link: &CourseLink) -> Result<(), String> {
    if !valid_course(link) {
        return Err("MAR_PORA:courseLinkFailed".into());
    }
    let state = state_folder(document)?;
    real_directory(&state)?;
    let target = state.join("course.json");
    if target
        .symlink_metadata()
        .map(|m| !m.is_file())
        .unwrap_or(false)
    {
        return Err("MAR_PORA:courseLinkFailed".into());
    }
    let mut temporary = tempfile::Builder::new()
        .prefix(".course-")
        .suffix(".tmp")
        .tempfile_in(&state)
        .map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(link).map_err(|e| e.to_string())? + "\n";
    temporary
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    temporary
        .persist(&target)
        .map_err(|e| e.error.to_string())?;
    Ok(())
}

#[derive(Serialize)]
pub struct SessionFile {
    pub name: String,
    pub content: String,
}

/// Earlier records beside a deck, oldest first; symlinks and odd files skipped.
pub fn list_records(document: &Path) -> Result<Vec<SessionFile>, String> {
    let directory = state_folder(document)?.join("sessions");
    let real = |path: &Path| path.symlink_metadata().map(|m| m.is_dir()).unwrap_or(false);
    if !real(&directory) || !real(directory.parent().unwrap()) {
        return Ok(Vec::new());
    }
    let mut names: Vec<String> = fs::read_dir(&directory)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.ends_with(".json") && !name.starts_with('.'))
        .collect();
    names.sort();
    names.truncate(MAX_LISTED);
    Ok(names
        .into_iter()
        .filter(|name| small_file(&directory.join(name), MAX_RECORD))
        .filter_map(|name| {
            let content = fs::read_to_string(directory.join(&name)).ok()?;
            Some(SessionFile { name, content })
        })
        .collect())
}

#[tauri::command]
pub async fn read_course_link(
    documents: tauri::State<'_, Documents>,
    document_path: String,
) -> Result<Option<CourseLink>, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        read_link(&require_grant(&documents, Path::new(&document_path))?)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn write_course_link(
    documents: tauri::State<'_, Documents>,
    document_path: String,
    course: String,
    name: String,
) -> Result<(), String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let document = require_grant(&documents, Path::new(&document_path))?;
        write_link(&document, &CourseLink { course, name })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_session_records(
    documents: tauri::State<'_, Documents>,
    document_path: String,
) -> Result<Vec<SessionFile>, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        list_records(&require_grant(&documents, Path::new(&document_path))?)
    })
    .await
    .map_err(|e| e.to_string())?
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

/// Write a downloaded session record where the teacher chose. The content
/// must be JSON; the file always ends in `.json`.
pub fn write_export(destination: &Path, content: &str) -> Result<PathBuf, String> {
    if content.len() > MAX_RECORD || serde_json::from_str::<serde_json::Value>(content).is_err() {
        return Err("MAR_PORA:invalidExport".into());
    }
    let mut destination = destination.to_path_buf();
    if destination.extension().and_then(|e| e.to_str()) != Some("json") {
        let name = destination
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "session".into());
        destination.set_file_name(format!("{name}.json"));
    }
    let folder = destination.parent().ok_or("MAR_PORA:invalidExport")?;
    let mut temporary = tempfile::Builder::new()
        .prefix(".marpora-")
        .suffix(".tmp")
        .tempfile_in(folder)
        .map_err(|e| e.to_string())?;
    temporary
        .write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    temporary
        .persist(&destination)
        .map_err(|e| e.error.to_string())?;
    Ok(destination)
}

#[tauri::command]
pub async fn export_session_record(
    app: tauri::AppHandle,
    suggested_name: String,
    content: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = app
            .dialog()
            .file()
            .add_filter("JSON", &["json"])
            .set_file_name(&suggested_name)
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let destination = selected.into_path().map_err(|e| e.to_string())?;
        let written = write_export(&destination, &content)?;
        Ok(Some(written.to_string_lossy().into_owned()))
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

    #[test]
    fn exports_a_record_as_json_only() {
        let folder = tempfile::tempdir().unwrap();
        let written =
            write_export(&folder.path().join("week 3-20261201"), "{\"version\":1}").unwrap();
        assert_eq!(written, folder.path().join("week 3-20261201.json"));
        assert_eq!(fs::read_to_string(&written).unwrap(), "{\"version\":1}");
        assert!(write_export(&folder.path().join("x.json"), "not json").is_err());
    }

    #[test]
    fn links_a_folder_to_a_course_and_lists_its_records() {
        let folder = tempfile::tempdir().unwrap();
        let deck = folder.path().join("deck.md");
        fs::write(&deck, "x").unwrap();
        assert_eq!(read_link(&deck).unwrap(), None);
        assert!(list_records(&deck).unwrap().is_empty());
        let link = CourseLink {
            course: "c-0123456789abcdef".into(),
            name: "CS 461".into(),
        };
        write_link(&deck, &link).unwrap();
        assert_eq!(read_link(&deck).unwrap(), Some(link));
        let bad = CourseLink {
            course: "../x".into(),
            name: "x".into(),
        };
        assert!(write_link(&deck, &bad).is_err());
        fs::write(folder.path().join(".marpora/course.json"), "{oops").unwrap();
        assert_eq!(read_link(&deck).unwrap(), None);

        store(&deck, "20261202-090000Z", "{\"version\":1}").unwrap();
        store(&deck, "20261201-090000Z", "{\"version\":1}").unwrap();
        fs::write(folder.path().join(".marpora/sessions/notes.txt"), "x").unwrap();
        let names: Vec<String> = list_records(&deck)
            .unwrap()
            .into_iter()
            .map(|file| file.name)
            .collect();
        assert_eq!(
            names,
            ["deck-20261201-090000Z.json", "deck-20261202-090000Z.json"]
        );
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
