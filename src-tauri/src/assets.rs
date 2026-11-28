use super::{require_grant, Documents, MAX_IMAGE};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{fs, io::Write, path::Path};

fn extension(bytes: &[u8], kind: &str) -> Result<&'static str, String> {
    match kind {
        "image/png" if bytes.starts_with(b"\x89PNG\r\n\x1a\n") => Ok("png"),
        "image/jpeg" if bytes.starts_with(b"\xff\xd8\xff") => Ok("jpg"),
        "image/gif" if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") => Ok("gif"),
        "image/webp" if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") => {
            Ok("webp")
        }
        "video/mp4" if bytes.get(4..8) == Some(b"ftyp") => Ok("mp4"),
        "video/webm" if bytes.starts_with(b"\x1a\x45\xdf\xa3") => Ok("webm"),
        _ => Err("MAR_PORA:unsupportedMedia".into()),
    }
}

pub fn store(document: &Path, bytes: &[u8], kind: &str) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() as u64 > MAX_IMAGE {
        return Err("MAR_PORA:mediaTooLarge".into());
    }
    let ext = extension(bytes, kind)?;
    let parent = document
        .parent()
        .ok_or("MAR_PORA:badDirectory")?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let directory = parent.join("assets");
    if !directory.exists() {
        fs::create_dir(&directory).map_err(|e| e.to_string())?;
    }
    // Never follow an assets symlink into a different directory.
    if directory
        .symlink_metadata()
        .map_err(|e| e.to_string())?
        .file_type()
        .is_symlink()
        || directory.canonicalize().map_err(|e| e.to_string())? != directory
    {
        return Err("MAR_PORA:imageOutside".into());
    }
    let mut temporary = tempfile::Builder::new()
        .prefix("media-")
        .suffix(&format!(".{ext}"))
        .tempfile_in(&directory)
        .map_err(|e| e.to_string())?;
    temporary.write_all(bytes).map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    let (_, path) = temporary.keep().map_err(|e| e.to_string())?;
    Ok(format!(
        "assets/{}",
        path.file_name().unwrap().to_string_lossy()
    ))
}

#[tauri::command]
pub async fn save_asset(
    documents: tauri::State<'_, Documents>,
    document_path: String,
    data: String,
    kind: String,
) -> Result<String, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let document = require_grant(&documents, Path::new(&document_path))?;
        if data.len() > (MAX_IMAGE as usize * 4 / 3 + 4) {
            return Err("MAR_PORA:mediaTooLarge".into());
        }
        let bytes = STANDARD.decode(data).map_err(|e| e.to_string())?;
        store(&document, &bytes, &kind)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn assets_are_unique_relative_files_and_reject_mismatched_types() {
        let root = tempfile::tempdir().unwrap();
        let doc = root.path().join("deck.md");
        let bytes = b"\x89PNG\r\n\x1a\npixels";
        let first = store(&doc, bytes, "image/png").unwrap();
        let second = store(&doc, bytes, "image/png").unwrap();
        assert_ne!(first, second);
        assert_eq!(fs::read(root.path().join(first)).unwrap(), bytes);
        assert!(store(&doc, b"<script>", "image/png").is_err());
    }
    #[cfg(unix)]
    #[test]
    fn asset_directory_cannot_escape_via_symlink() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), root.path().join("assets")).unwrap();
        assert!(store(&root.path().join("deck.md"), b"GIF89aimage", "image/gif").is_err());
        assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 0);
    }
}
