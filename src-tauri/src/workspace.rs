use super::{decode_document, grant, read_limited, require_grant, Documents, OpenDocument};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Default)]
pub struct Folders(pub Arc<Mutex<HashSet<PathBuf>>>);

#[derive(Serialize, Deserialize, Clone)]
pub struct Folder {
    path: String,
    name: String,
}
#[derive(Serialize, Debug)]
pub struct Entry {
    name: String,
    path: String,
    directory: bool,
}

fn authorized_folder(folders: &Folders, root: &str) -> Result<PathBuf, String> {
    let path = Path::new(root)
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !folders
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .contains(&path)
    {
        return Err("MAR_PORA:folderPermission".into());
    }
    Ok(path)
}

fn contained(root: &Path, path: &Path) -> Result<PathBuf, String> {
    let canonical = path.canonicalize().map_err(|error| error.to_string())?;
    if !canonical.starts_with(root.canonicalize().map_err(|error| error.to_string())?) {
        return Err("MAR_PORA:folderPermission".into());
    }
    Ok(canonical)
}

fn supported(path: &Path) -> bool {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_lowercase();
    ["md", "markdown", "mdown", "txt", "html", "htm", "pdf"].contains(&extension.as_str())
}

fn entries(root: &Path, folder: &Path) -> Result<Vec<Entry>, String> {
    let folder = contained(root, folder)?;
    let mut result = Vec::new();
    for item in fs::read_dir(folder).map_err(|error| error.to_string())? {
        let item = item.map_err(|error| error.to_string())?;
        let file_type = item.file_type().map_err(|error| error.to_string())?;
        let name = item.file_name().to_string_lossy().into_owned();
        if file_type.is_symlink()
            || name.starts_with('.')
            || ["node_modules", "target", "dist"].contains(&name.as_str())
        {
            continue;
        }
        if file_type.is_dir() || (file_type.is_file() && supported(&item.path())) {
            result.push(Entry {
                name,
                path: item.path().to_string_lossy().into_owned(),
                directory: file_type.is_dir(),
            });
        }
        if result.len() > 10_000 {
            return Err("MAR_PORA:folderTooLarge".into());
        }
    }
    result.sort_by(|a, b| {
        b.directory
            .cmp(&a.directory)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(result)
}

pub fn register_folder(folders: &Folders, path: &Path) -> Result<Folder, String> {
    let path = path.canonicalize().map_err(|error| error.to_string())?;
    if !path.is_dir() {
        return Err("MAR_PORA:badDirectory".into());
    }
    let name = path
        .file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned();
    folders
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .insert(path.clone());
    Ok(Folder {
        path: path.to_string_lossy().into_owned(),
        name,
    })
}

#[tauri::command]
pub async fn open_folder(
    app: tauri::AppHandle,
    folders: tauri::State<'_, Folders>,
) -> Result<Option<Folder>, String> {
    let folders = folders.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let path = selected.into_path().map_err(|error| error.to_string())?;
        let folder = register_folder(&folders, &path)?;
        remember_folder(&app, &folder)?;
        Ok(Some(folder))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn list_folder(
    folders: tauri::State<'_, Folders>,
    root: String,
    path: String,
) -> Result<Vec<Entry>, String> {
    let folders = folders.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = authorized_folder(&folders, &root)?;
        entries(&root, Path::new(&path))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn open_workspace_file(
    folders: tauri::State<'_, Folders>,
    documents: tauri::State<'_, Documents>,
    root: String,
    path: String,
) -> Result<OpenDocument, String> {
    let folders = folders.inner().clone();
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = authorized_folder(&folders, &root)?;
        let path = contained(&root, Path::new(&path))?;
        let document = decode_document(&path)?;
        grant(&documents, path)?;
        Ok(document)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn read_document(
    documents: tauri::State<'_, Documents>,
    path: String,
) -> Result<OpenDocument, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let path = require_grant(&documents, Path::new(&path))?;
        decode_document(&path)
    })
    .await
    .map_err(|error| error.to_string())?
}

pub fn resource_path(
    folders: &Folders,
    document: &Path,
    relative: &str,
) -> Result<PathBuf, String> {
    let document = document.canonicalize().map_err(|error| error.to_string())?;
    let directory = document.parent().ok_or("MAR_PORA:badDirectory")?;
    let root = folders
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .iter()
        .filter(|root| document.starts_with(root))
        .max_by_key(|root| root.components().count())
        .cloned()
        .unwrap_or_else(|| directory.to_path_buf());
    if Path::new(relative).is_absolute() {
        return Err("MAR_PORA:imageOutside".into());
    }
    contained(&root, &directory.join(relative))
}

#[tauri::command]
pub async fn read_resource(
    folders: tauri::State<'_, Folders>,
    documents: tauri::State<'_, Documents>,
    document_path: String,
    relative_path: String,
) -> Result<String, String> {
    let documents = documents.inner().clone();
    let folders = folders.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let document = require_grant(&documents, Path::new(&document_path))?;
        let relative = relative_path
            .split(['?', '#'])
            .next()
            .unwrap_or(&relative_path);
        let path = resource_path(&folders, &document, relative)?;
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_lowercase();
        let mime = match extension.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "svg" => "image/svg+xml",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "avif" => "image/avif",
            "mp4" => "video/mp4",
            "webm" => "video/webm",
            "css" => "text/css",
            "woff2" => "font/woff2",
            "woff" => "font/woff",
            "ttf" => "font/ttf",
            "otf" => "font/otf",
            _ => return Err("MAR_PORA:unsupportedImage".into()),
        };
        Ok(format!(
            "data:{};base64,{}",
            mime,
            STANDARD.encode(read_limited(&path, 20 * 1024 * 1024)?)
        ))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folder_entries_are_lazy_sorted_and_limited_to_supported_documents() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("folder")).unwrap();
        fs::create_dir(dir.path().join("node_modules")).unwrap();
        for file in ["B.md", "a.pdf", "deck.html", "ignore.exe", ".hidden.md"] {
            fs::write(dir.path().join(file), "").unwrap();
        }
        let found = entries(dir.path(), dir.path()).unwrap();
        assert_eq!(
            found
                .iter()
                .map(|item| item.name.as_str())
                .collect::<Vec<_>>(),
            vec!["folder", "a.pdf", "B.md", "deck.html"]
        );
    }
    #[test]
    fn workspace_resources_can_use_parent_paths_but_not_escape_the_granted_root() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("slides")).unwrap();
        fs::write(dir.path().join("image.png"), "pixel").unwrap();
        let file = dir.path().join("slides/deck.md");
        fs::write(&file, "deck").unwrap();
        let folders = Folders::default();
        folders
            .0
            .lock()
            .unwrap()
            .insert(dir.path().canonicalize().unwrap());
        assert!(resource_path(&folders, &file, "../image.png").is_ok());
        assert!(resource_path(&folders, &file, "../../private.png").is_err());
    }
}

fn history_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("workspaces.json"))
}
fn history(app: &tauri::AppHandle) -> Result<Vec<Folder>, String> {
    let path = history_path(app)?;
    if !path.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&read_limited(&path, 64 * 1024)?).map_err(|e| e.to_string())
}
pub fn remember_folder(app: &tauri::AppHandle, folder: &Folder) -> Result<(), String> {
    let mut items = history(app).unwrap_or_default();
    items.retain(|item| item.path != folder.path);
    items.insert(0, folder.clone());
    items.truncate(8);
    let path = history_path(app)?;
    let parent = path.parent().ok_or("MAR_PORA:badDirectory")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    file.write_all(&serde_json::to_vec(&items).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn recent_folders(app: tauri::AppHandle) -> Result<Vec<Folder>, String> {
    history(&app)
}
#[tauri::command]
pub fn reopen_folder(
    app: tauri::AppHandle,
    folders: tauri::State<'_, Folders>,
    path: String,
) -> Result<Folder, String> {
    if !history(&app)?.iter().any(|item| item.path == path) {
        return Err("MAR_PORA:folderPermission".into());
    }
    let folder = register_folder(&folders, Path::new(&path))?;
    remember_folder(&app, &folder)?;
    Ok(folder)
}
fn create_file(root: &Path, name: &str, text: &str) -> Result<PathBuf, String> {
    if name.is_empty()
        || name.len() > 200
        || name.starts_with('.')
        || name.contains(['/', '\\', ':'])
        || !name.to_lowercase().ends_with(".md")
    {
        return Err("MAR_PORA:invalidDocumentName".into());
    }
    let destination = root.join(name);
    let mut temporary = tempfile::NamedTempFile::new_in(root).map_err(|e| e.to_string())?;
    temporary
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())?;
    temporary.persist_noclobber(&destination).map_err(|e| {
        if e.error.kind() == std::io::ErrorKind::AlreadyExists {
            "MAR_PORA:fileExists".into()
        } else {
            e.to_string()
        }
    })?;
    Ok(destination)
}
#[tauri::command]
pub async fn create_workspace_document(
    folders: tauri::State<'_, Folders>,
    documents: tauri::State<'_, Documents>,
    root: String,
    name: String,
    slides: bool,
) -> Result<OpenDocument, String> {
    let folders = folders.inner().clone();
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = authorized_folder(&folders, &root)?;
        let source = if slides { "---\nmarp: true\ntheme: default\npaginate: true\n---\n\n# Your next idea\n\n---\n\n## Make it clear\n" } else { "# Untitled\n" };
        let path = create_file(&root, &name, source)?;
        let document = decode_document(&path)?; grant(&documents, path.canonicalize().map_err(|e| e.to_string())?)?; Ok(document)
    }).await.map_err(|e| e.to_string())?
}
#[cfg(test)]
mod creation_tests {
    use super::*;
    #[test]
    fn creating_documents_never_overwrites_or_escapes() {
        let root = tempfile::tempdir().unwrap();
        let path = create_file(root.path(), "deck.md", "original").unwrap();
        assert!(create_file(root.path(), "deck.md", "replaced").is_err());
        for name in [
            "../out.md",
            "sub/file.md",
            ".hidden.md",
            "foo.pdf",
            "C:\\out.md",
        ] {
            assert!(create_file(root.path(), name, "").is_err());
        }
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }
}

#[tauri::command]
pub fn document_stamp(
    documents: tauri::State<'_, Documents>,
    path: String,
) -> Result<String, String> {
    let path = require_grant(&documents, Path::new(&path))?;
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    let modified = metadata
        .modified()
        .map_err(|e| e.to_string())?
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    Ok(format!("{}:{}", metadata.len(), modified))
}
