use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager,
};
use tauri_plugin_dialog::DialogExt;
mod account;
mod assets;
mod export;
mod presenter;
mod sessions;
mod updates;
mod workspace;

const MAX_DOCUMENT: u64 = 16 * 1024 * 1024;
const MAX_IMAGE: u64 = 20 * 1024 * 1024;

#[derive(Default, Clone)]
struct Documents(Arc<Mutex<HashSet<PathBuf>>>);

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct OpenDocument {
    path: String,
    text: String,
    line_ending: String,
    bom: bool,
    kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<String>,
}

fn read_limited(path: &Path, limit: u64) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if !metadata.is_file() || metadata.len() > limit {
        return Err("MAR_PORA:invalidFile".to_string());
    }
    fs::read(path).map_err(|e| e.to_string())
}

fn decode_document(path: &Path) -> Result<OpenDocument, String> {
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    let extension = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if extension == "pdf" {
        let bytes = read_limited(&path, 64 * 1024 * 1024)?;
        if !bytes.starts_with(b"%PDF-") {
            return Err("MAR_PORA:invalidPdf".into());
        }
        return Ok(OpenDocument {
            path: path.to_string_lossy().into_owned(),
            text: String::new(),
            line_ending: "lf".into(),
            bom: false,
            kind: "pdf".into(),
            data: Some(STANDARD.encode(bytes)),
        });
    }
    if !["md", "markdown", "mdown", "txt", "html", "htm"].contains(&extension.as_str()) {
        return Err("MAR_PORA:markdownOnly".into());
    }
    let raw = String::from_utf8(read_limited(&path, MAX_DOCUMENT)?)
        .map_err(|_| "MAR_PORA:badEncoding".to_string())?;
    Ok(OpenDocument {
        path: path.to_string_lossy().into_owned(),
        text: raw.trim_start_matches('\u{feff}').replace("\r\n", "\n"),
        line_ending: if raw.contains("\r\n") { "crlf" } else { "lf" }.into(),
        bom: raw.starts_with('\u{feff}'),
        kind: if ["html", "htm"].contains(&extension.as_str()) {
            "html"
        } else {
            "markdown"
        }
        .into(),
        data: None,
    })
}

fn grant(documents: &Documents, path: PathBuf) -> Result<(), String> {
    documents.0.lock().map_err(|e| e.to_string())?.insert(path);
    Ok(())
}

fn require_grant(documents: &Documents, path: &Path) -> Result<PathBuf, String> {
    let canonical = path.canonicalize().map_err(|e| e.to_string())?;
    if !documents
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .contains(&canonical)
    {
        return Err("MAR_PORA:grantRequired".into());
    }
    Ok(canonical)
}

#[tauri::command]
async fn open_document(
    app: tauri::AppHandle,
    documents: tauri::State<'_, Documents>,
) -> Result<Option<OpenDocument>, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = app
            .dialog()
            .file()
            .add_filter(
                "Documents",
                &["md", "markdown", "mdown", "txt", "html", "htm", "pdf"],
            )
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = selected.into_path().map_err(|e| e.to_string())?;
        let document = decode_document(&path)?;
        grant(&documents, PathBuf::from(&document.path))?;
        Ok(Some(document))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_document(
    path: &Path,
    text: &str,
    expected: Option<&str>,
    line_ending: &str,
    bom: bool,
) -> Result<(), String> {
    if text.len() as u64 > MAX_DOCUMENT {
        return Err("MAR_PORA:documentTooLarge".into());
    }
    if let Some(expected) = expected {
        let disk = decode_document(path)?;
        if disk.text != expected {
            return Err("MAR_PORA:diskConflict".into());
        }
    }
    let parent = path.parent().ok_or("MAR_PORA:badDirectory")?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    if let Ok(metadata) = fs::metadata(path) {
        temporary
            .as_file()
            .set_permissions(metadata.permissions())
            .map_err(|e| e.to_string())?;
    }
    let body = if line_ending == "crlf" {
        text.replace('\n', "\r\n")
    } else {
        text.to_string()
    };
    if bom {
        temporary
            .write_all(b"\xef\xbb\xbf")
            .map_err(|e| e.to_string())?;
    }
    temporary
        .write_all(body.as_bytes())
        .map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    temporary.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}

#[tauri::command]
async fn save_document(
    app: tauri::AppHandle,
    documents: tauri::State<'_, Documents>,
    path: Option<String>,
    text: String,
    expected: Option<String>,
    line_ending: String,
    bom: bool,
    suggested_name: String,
) -> Result<Option<String>, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (destination, expected) = if let Some(path) = path {
            let destination = require_grant(&documents, Path::new(&path))?;
            if expected.is_none() {
                return Err("MAR_PORA:missingVersion".into());
            }
            (destination, expected)
        } else {
            let Some(selected) = app
                .dialog()
                .file()
                .add_filter("Markdown", &["md"])
                .set_file_name(&suggested_name)
                .blocking_save_file()
            else {
                return Ok(None);
            };
            let mut destination = selected.into_path().map_err(|e| e.to_string())?;
            if destination.extension().is_none() {
                destination.set_extension("md");
            }
            (destination, None)
        };
        write_document(&destination, &text, expected.as_deref(), &line_ending, bom)?;
        let canonical = destination.canonicalize().map_err(|e| e.to_string())?;
        grant(&documents, canonical.clone())?;
        Ok(Some(canonical.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn open_theme(app: tauri::AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = app
            .dialog()
            .file()
            .add_filter("Marp theme or Marpora pack", &["css", "json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = selected.into_path().map_err(|e| e.to_string())?;
        let text =
            String::from_utf8(read_limited(&path, 2 * 1024 * 1024)?).map_err(|e| e.to_string())?;
        Ok(Some(text))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_theme_pack(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    suggested_name: String,
    content: String,
) -> Result<bool, String> {
    if window.label() != "main"
        || content.len() > 2 * 1024 * 1024
        || suggested_name.len() > 120
        || suggested_name.contains(['/', '\\'])
    {
        return Err("MAR_PORA:invalidThemePack".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = app
            .dialog()
            .file()
            .set_file_name(&suggested_name)
            .add_filter("Marpora theme pack", &["json"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = selected.into_path().map_err(|e| e.to_string())?;
        write_document(&path, &content, None, "lf", false)?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn image_path(root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let relative_path = relative_path.split(['?', '#']).next().unwrap_or("");
    let relative = Path::new(relative_path);
    if relative.is_absolute() {
        return Err("MAR_PORA:relativeImage".into());
    }
    let canonical = root
        .join(relative)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !canonical.starts_with(root) {
        return Err("MAR_PORA:imageOutside".into());
    }
    Ok(canonical)
}

#[tauri::command]
async fn read_image(
    documents: tauri::State<'_, Documents>,
    document_path: String,
    relative_path: String,
) -> Result<String, String> {
    let documents = documents.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let document = require_grant(&documents, Path::new(&document_path))?;
        let root = document.parent().ok_or("MAR_PORA:badDirectory")?;
        let image = image_path(root, &relative_path)?;
        let ext = image
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        let mime = match ext.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "avif" => "image/avif",
            "svg" => "image/svg+xml",
            _ => return Err("MAR_PORA:unsupportedImage".into()),
        };
        let bytes = read_limited(&image, MAX_IMAGE)?;
        Ok(format!("data:{};base64,{}", mime, STANDARD.encode(bytes)))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn menu_label(language: &str, key: &'static str) -> &'static str {
    match (language, key) {
        ("zh", "new") => "新建",
        ("zh", "open") => "打开…",
        ("zh", "save") => "保存",
        ("zh", "save-as") => "另存为…",
        ("zh", "quit") => "退出 Marpora",
        ("zh", "about") => "关于 Marpora",
        ("zh", "hide") => "隐藏 Marpora",
        ("zh", "hide-others") => "隐藏其他",
        ("zh", "show-all") => "显示全部",
        ("zh", "open-folder") => "打开文件夹…",
        ("zh", "close-tab") => "关闭标签页",
        ("zh", "export-html") => "导出 HTML…",
        ("zh", "export-pdf") => "导出 PDF…",
        ("zh", "file") => "文件",
        ("zh", "edit") => "编辑",
        ("zh", "undo") => "撤销",
        ("zh", "redo") => "重做",
        ("zh", "cut") => "剪切",
        ("zh", "copy") => "复制",
        ("zh", "paste") => "粘贴",
        ("zh", "select-all") => "全选",

        ("zh-TW", "new") => "新增",
        ("zh-TW", "open") => "開啟…",
        ("zh-TW", "save") => "儲存",
        ("zh-TW", "save-as") => "另存新檔…",
        ("zh-TW", "quit") => "結束 Marpora",
        ("zh-TW", "about") => "關於 Marpora",
        ("zh-TW", "hide") => "隱藏 Marpora",
        ("zh-TW", "hide-others") => "隱藏其他",
        ("zh-TW", "show-all") => "顯示全部",
        ("zh-TW", "open-folder") => "開啟資料夾…",
        ("zh-TW", "close-tab") => "關閉分頁",
        ("zh-TW", "export-html") => "匯出 HTML…",
        ("zh-TW", "export-pdf") => "匯出 PDF…",
        ("zh-TW", "file") => "檔案",
        ("zh-TW", "edit") => "編輯",
        ("zh-TW", "undo") => "復原",
        ("zh-TW", "redo") => "重做",
        ("zh-TW", "cut") => "剪下",
        ("zh-TW", "copy") => "複製",
        ("zh-TW", "paste") => "貼上",
        ("zh-TW", "select-all") => "全選",

        ("ja", "new") => "新規",
        ("ja", "open") => "開く…",
        ("ja", "save") => "保存",
        ("ja", "save-as") => "名前を付けて保存…",
        ("ja", "quit") => "Marpora を終了",
        ("ja", "about") => "Marpora について",
        ("ja", "hide") => "Marpora を非表示",
        ("ja", "hide-others") => "ほかを非表示",
        ("ja", "show-all") => "すべて表示",
        ("ja", "open-folder") => "フォルダを開く…",
        ("ja", "close-tab") => "タブを閉じる",
        ("ja", "export-html") => "HTML を書き出す…",
        ("ja", "export-pdf") => "PDF を書き出す…",
        ("ja", "file") => "ファイル",
        ("ja", "edit") => "編集",
        ("ja", "undo") => "元に戻す",
        ("ja", "redo") => "やり直す",
        ("ja", "cut") => "切り取り",
        ("ja", "copy") => "コピー",
        ("ja", "paste") => "貼り付け",
        ("ja", "select-all") => "すべて選択",

        ("de", "new") => "Neu",
        ("de", "open") => "Öffnen…",
        ("de", "save") => "Speichern",
        ("de", "save-as") => "Speichern unter…",
        ("de", "quit") => "Marpora beenden",
        ("de", "about") => "Über Marpora",
        ("de", "hide") => "Marpora ausblenden",
        ("de", "hide-others") => "Andere ausblenden",
        ("de", "show-all") => "Alle einblenden",
        ("de", "open-folder") => "Ordner öffnen…",
        ("de", "close-tab") => "Tab schließen",
        ("de", "export-html") => "HTML exportieren…",
        ("de", "export-pdf") => "PDF exportieren…",
        ("de", "file") => "Ablage",
        ("de", "edit") => "Bearbeiten",
        ("de", "undo") => "Widerrufen",
        ("de", "redo") => "Wiederholen",
        ("de", "cut") => "Ausschneiden",
        ("de", "copy") => "Kopieren",
        ("de", "paste") => "Einsetzen",
        ("de", "select-all") => "Alles auswählen",

        ("ko", "new") => "새로 만들기",
        ("ko", "open") => "열기…",
        ("ko", "save") => "저장",
        ("ko", "save-as") => "다른 이름으로 저장…",
        ("ko", "quit") => "Marpora 종료",
        ("ko", "about") => "Marpora 정보",
        ("ko", "hide") => "Marpora 가리기",
        ("ko", "hide-others") => "기타 가리기",
        ("ko", "show-all") => "모두 보기",
        ("ko", "open-folder") => "폴더 열기…",
        ("ko", "close-tab") => "탭 닫기",
        ("ko", "export-html") => "HTML 내보내기…",
        ("ko", "export-pdf") => "PDF 내보내기…",
        ("ko", "file") => "파일",
        ("ko", "edit") => "편집",
        ("ko", "undo") => "실행 취소",
        ("ko", "redo") => "다시 실행",
        ("ko", "cut") => "오려두기",
        ("ko", "copy") => "복사하기",
        ("ko", "paste") => "붙여넣기",
        ("ko", "select-all") => "모두 선택",

        ("fr", "new") => "Nouveau",
        ("fr", "open") => "Ouvrir…",
        ("fr", "save") => "Enregistrer",
        ("fr", "save-as") => "Enregistrer sous…",
        ("fr", "quit") => "Quitter Marpora",
        ("fr", "about") => "À propos de Marpora",
        ("fr", "hide") => "Masquer Marpora",
        ("fr", "hide-others") => "Masquer les autres",
        ("fr", "show-all") => "Tout afficher",
        ("fr", "open-folder") => "Ouvrir un dossier…",
        ("fr", "close-tab") => "Fermer l’onglet",
        ("fr", "export-html") => "Exporter en HTML…",
        ("fr", "export-pdf") => "Exporter en PDF…",
        ("fr", "file") => "Fichier",
        ("fr", "edit") => "Édition",
        ("fr", "undo") => "Annuler",
        ("fr", "redo") => "Rétablir",
        ("fr", "cut") => "Couper",
        ("fr", "copy") => "Copier",
        ("fr", "paste") => "Coller",
        ("fr", "select-all") => "Tout sélectionner",

        ("es", "new") => "Nuevo",
        ("es", "open") => "Abrir…",
        ("es", "save") => "Guardar",
        ("es", "save-as") => "Guardar como…",
        ("es", "quit") => "Salir de Marpora",
        ("es", "about") => "Acerca de Marpora",
        ("es", "hide") => "Ocultar Marpora",
        ("es", "hide-others") => "Ocultar otros",
        ("es", "show-all") => "Mostrar todo",
        ("es", "open-folder") => "Abrir carpeta…",
        ("es", "close-tab") => "Cerrar pestaña",
        ("es", "export-html") => "Exportar HTML…",
        ("es", "export-pdf") => "Exportar PDF…",
        ("es", "file") => "Archivo",
        ("es", "edit") => "Edición",
        ("es", "undo") => "Deshacer",
        ("es", "redo") => "Rehacer",
        ("es", "cut") => "Cortar",
        ("es", "copy") => "Copiar",
        ("es", "paste") => "Pegar",
        ("es", "select-all") => "Seleccionar todo",

        ("pt", "new") => "Novo",
        ("pt", "open") => "Abrir…",
        ("pt", "save") => "Salvar",
        ("pt", "save-as") => "Salvar como…",
        ("pt", "quit") => "Sair do Marpora",
        ("pt", "about") => "Sobre o Marpora",
        ("pt", "hide") => "Ocultar Marpora",
        ("pt", "hide-others") => "Ocultar outros",
        ("pt", "show-all") => "Mostrar tudo",
        ("pt", "open-folder") => "Abrir pasta…",
        ("pt", "close-tab") => "Fechar aba",
        ("pt", "export-html") => "Exportar HTML…",
        ("pt", "export-pdf") => "Exportar PDF…",
        ("pt", "file") => "Arquivo",
        ("pt", "edit") => "Editar",
        ("pt", "undo") => "Desfazer",
        ("pt", "redo") => "Refazer",
        ("pt", "cut") => "Recortar",
        ("pt", "copy") => "Copiar",
        ("pt", "paste") => "Colar",
        ("pt", "select-all") => "Selecionar tudo",

        (_, "new") => "New",
        (_, "open") => "Open…",
        (_, "save") => "Save",
        (_, "save-as") => "Save as…",
        (_, "quit") => "Quit Marpora",
        (_, "about") => "About Marpora",
        (_, "hide") => "Hide Marpora",
        (_, "hide-others") => "Hide Others",
        (_, "show-all") => "Show All",
        (_, "open-folder") => "Open Folder…",
        (_, "close-tab") => "Close Tab",
        (_, "export-html") => "Export HTML…",
        (_, "export-pdf") => "Export PDF…",
        (_, "file") => "File",
        (_, "edit") => "Edit",
        (_, "undo") => "Undo",
        (_, "redo") => "Redo",
        (_, "cut") => "Cut",
        (_, "copy") => "Copy",
        (_, "paste") => "Paste",
        (_, "select-all") => "Select All",
        (_, other) => other,
    }
}

fn build_menu(app: &tauri::AppHandle, language: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let label = |key: &'static str| menu_label(language, key);
    let new = MenuItem::with_id(app, "new", label("new"), true, Some("CmdOrCtrl+N"))?;
    let open = MenuItem::with_id(app, "open", label("open"), true, Some("CmdOrCtrl+O"))?;
    let save = MenuItem::with_id(app, "save", label("save"), true, Some("CmdOrCtrl+S"))?;
    let save_as = MenuItem::with_id(
        app,
        "save-as",
        label("save-as"),
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let quit = MenuItem::with_id(app, "quit", label("quit"), true, Some("CmdOrCtrl+Q"))?;
    #[cfg(target_os = "macos")]
    let application = Submenu::with_items(
        app,
        "Marpora",
        true,
        &[
            &PredefinedMenuItem::about(app, Some(label("about")), None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(label("hide")))?,
            &PredefinedMenuItem::hide_others(app, Some(label("hide-others")))?,
            &PredefinedMenuItem::show_all(app, Some(label("show-all")))?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    #[cfg(not(target_os = "macos"))]
    let application = Submenu::with_items(
        app,
        "Marpora",
        true,
        &[
            &PredefinedMenuItem::about(app, Some(label("about")), None)?,
            &quit,
        ],
    )?;
    let open_folder = MenuItem::with_id(
        app,
        "open-folder",
        label("open-folder"),
        true,
        Some("CmdOrCtrl+Shift+O"),
    )?;
    let close_tab = MenuItem::with_id(
        app,
        "close-tab",
        label("close-tab"),
        true,
        Some("CmdOrCtrl+W"),
    )?;
    let export_html =
        MenuItem::with_id(app, "export-html", label("export-html"), true, None::<&str>)?;
    let export_pdf = MenuItem::with_id(app, "export-pdf", label("export-pdf"), true, None::<&str>)?;
    let file = Submenu::with_items(
        app,
        label("file"),
        true,
        &[
            &new,
            &open,
            &open_folder,
            &save,
            &save_as,
            &PredefinedMenuItem::separator(app)?,
            &export_html,
            &export_pdf,
            &PredefinedMenuItem::separator(app)?,
            &close_tab,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        label("edit"),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(label("undo")))?,
            &PredefinedMenuItem::redo(app, Some(label("redo")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(label("cut")))?,
            &PredefinedMenuItem::copy(app, Some(label("copy")))?,
            &PredefinedMenuItem::paste(app, Some(label("paste")))?,
            &PredefinedMenuItem::select_all(app, Some(label("select-all")))?,
        ],
    )?;
    Menu::with_items(app, &[&application, &file, &edit])
}

#[tauri::command]
fn set_language(app: tauri::AppHandle, language: String) -> Result<(), String> {
    let menu = build_menu(&app, &language).map_err(|error| error.to_string())?;
    app.set_menu(menu).map_err(|error| error.to_string())?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .manage(Documents::default())
        .manage(updates::Updates::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(presenter::Presentation::default())
        .manage(workspace::Folders::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            updates::updater_status,
            updates::check_update,
            updates::download_update,
            updates::install_update,
            assets::save_asset,
            workspace::recent_folders,
            workspace::reopen_folder,
            workspace::create_workspace_document,
            open_document,
            save_document,
            open_theme,
            save_theme_pack,
            read_image,
            set_language,
            workspace::open_folder,
            workspace::list_folder,
            workspace::open_workspace_file,
            workspace::read_document,
            workspace::document_stamp,
            workspace::read_resource,
            export::export_document,
            presenter::presentation_displays,
            presenter::presentation_open,
            presenter::presentation_snapshot,
            presenter::presentation_focus,
            presenter::presentation_update,
            presenter::presentation_ink,
            presenter::presentation_overlay,
            sessions::save_session_record,
            sessions::read_course_link,
            sessions::write_course_link,
            sessions::list_session_records,
            sessions::export_session_record,
            account::account_token_get,
            account::account_token_set,
            account::account_token_delete,
            presenter::presentation_fullscreen,
            presenter::presentation_action,
            presenter::presentation_ready,
            presenter::presentation_close,
            presenter::presentation_health
        ])
        .menu(|app| build_menu(app, "en"))
        .on_menu_event(|app, event| {
            let _ = app.emit("menu-action", event.id().as_ref());
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                presenter::window_destroyed(window);
            }
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let paths = paths.clone();
                let app = window.app_handle().clone();
                tauri::async_runtime::spawn_blocking(move || {
                    for path in paths {
                        if path.is_dir() {
                            match workspace::register_folder(
                                &app.state::<workspace::Folders>(),
                                &path,
                            ) {
                                Ok(folder) => {
                                    let _ = workspace::remember_folder(&app, &folder);
                                    let _ = app.emit("folder-dropped", folder);
                                }
                                Err(error) => {
                                    let _ = app.emit("document-error", error);
                                }
                            }
                            continue;
                        }
                        let ext = path
                            .extension()
                            .and_then(|v| v.to_str())
                            .unwrap_or("")
                            .to_lowercase();
                        let kind = match ext.as_str() {
                            "png" => Some("image/png"),
                            "jpg" | "jpeg" => Some("image/jpeg"),
                            "gif" => Some("image/gif"),
                            "webp" => Some("image/webp"),
                            "mp4" => Some("video/mp4"),
                            "webm" => Some("video/webm"),
                            _ => None,
                        };
                        if let Some(kind) = kind {
                            match read_limited(&path, MAX_IMAGE) {
                                Ok(bytes) => {
                                    let _ =
                                        app.emit("media-dropped", (kind, STANDARD.encode(bytes)));
                                }
                                Err(error) => {
                                    let _ = app.emit("document-error", error);
                                }
                            }
                            continue;
                        }
                        match decode_document(&path) {
                            Ok(document) => {
                                let _ =
                                    grant(&app.state::<Documents>(), PathBuf::from(&document.path));
                                let _ = app.emit("document-dropped", document);
                            }
                            Err(error) => {
                                let _ = app.emit("document-error", error);
                            }
                        }
                    }
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("Unable to start Marpora");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_utf8_bom_crlf_and_rejects_external_edits() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("中文.md");
        write_document(&path, "# 你好\n\ntext\n", None, "crlf", true).unwrap();
        assert_eq!(
            fs::read(&path).unwrap(),
            "\u{feff}# 你好\r\n\r\ntext\r\n".as_bytes()
        );
        let doc = decode_document(&path).unwrap();
        assert!(doc.bom);
        assert_eq!(doc.line_ending, "crlf");
        fs::write(&path, "external change").unwrap();
        assert!(write_document(&path, "replacement", Some(&doc.text), "lf", false).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "external change");
    }

    #[test]
    fn image_paths_cannot_escape_document_folder() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("slides");
        fs::create_dir(&folder).unwrap();
        fs::write(dir.path().join("private.png"), "private").unwrap();
        assert!(image_path(&folder, "../private.png").is_err());
    }

    #[test]
    fn native_file_access_requires_a_user_grant() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("file.md");
        fs::write(&path, "hi").unwrap();
        let documents = Documents::default();
        assert!(require_grant(&documents, &path).is_err());
        grant(&documents, path.canonicalize().unwrap()).unwrap();
        assert!(require_grant(&documents, &path).is_ok());
    }
}
