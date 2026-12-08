use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Emitter, Manager, State};
use walkdir::WalkDir;

struct StartupState {
    initial_file: Mutex<Option<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: String,
    pub children: Option<Vec<FileNode>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub content: String,
    pub encoding: String,
    pub size: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub line: usize,
    pub text: String,
    pub match_start: usize,
    pub match_end: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchFileResult {
    pub path: String,
    pub name: String,
    pub rel_path: String,
    pub matches: Vec<SearchMatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    pub id: String,
    pub name: String,
    pub rel_path: String,
    pub extension: String,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub raw_target: String,
    pub heading: Option<String>,
    pub line: usize,
    pub snippet: String,
    pub resolved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceGraph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedEntry {
    pub old_path: String,
    pub new_path: String,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveFailure {
    pub path: String,
    pub name: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveEntriesResult {
    pub moved: Vec<MovedEntry>,
    pub skipped: Vec<String>,
    pub failed: Vec<MoveFailure>,
}

fn clean_windows_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        s
    }
}

fn normalize_path(path_str: &str) -> PathBuf {
    let p = PathBuf::from(path_str);
    match fs::canonicalize(&p) {
        Ok(canon) => PathBuf::from(clean_windows_path(&canon)),
        Err(_) => p,
    }
}

fn is_markdown_doc(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => matches!(
            ext.to_lowercase().as_str(),
            "md" | "markdown" | "mdown" | "mkd" | "mdx"
        ),
        None => false,
    }
}

fn is_supported_dotfile(file_name: &str) -> bool {
    let lower = file_name.to_lowercase();
    matches!(
        lower.as_str(),
        ".gitignore"
            | ".gitattributes"
            | ".gitmodules"
            | ".dockerignore"
            | ".editorconfig"
            | ".env"
            | ".env.local"
            | ".env.development"
            | ".env.production"
            | ".env.example"
            | ".npmrc"
            | ".nvmrc"
            | ".prettierrc"
            | ".prettierignore"
            | ".eslintrc"
            | ".eslintignore"
            | ".babelrc"
            | ".browserslistrc"
    ) || lower.starts_with(".env.")
}

fn is_supported_special_name(file_name: &str) -> bool {
    let lower = file_name.to_lowercase();
    matches!(
        lower.as_str(),
        "dockerfile"
            | "makefile"
            | "cmakelists.txt"
            | "jenkinsfile"
            | "vagrantfile"
            | "procfile"
            | "license"
            | "readme"
            | "changelog"
            | "authors"
            | "gemfile"
            | "rakefile"
            | "podfile"
    )
}

fn is_supported_doc(path: &Path) -> bool {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    if is_supported_dotfile(file_name) || is_supported_special_name(file_name) {
        return true;
    }
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => matches!(
            ext.to_lowercase().as_str(),
            "md" | "markdown"
                | "mdown"
                | "mkd"
                | "mdx"
                | "txt"
                | "log"
                | "csv"
                | "java"
                | "kt"
                | "kts"
                | "scala"
                | "groovy"
                | "gradle"
                | "lua"
                | "py"
                | "pyw"
                | "pyi"
                | "js"
                | "mjs"
                | "cjs"
                | "jsx"
                | "ts"
                | "tsx"
                | "json"
                | "jsonc"
                | "json5"
                | "yml"
                | "yaml"
                | "toml"
                | "xml"
                | "html"
                | "htm"
                | "xhtml"
                | "svg"
                | "css"
                | "scss"
                | "sass"
                | "less"
                | "vue"
                | "svelte"
                | "rs"
                | "go"
                | "c"
                | "h"
                | "cpp"
                | "cc"
                | "cxx"
                | "hpp"
                | "hh"
                | "cs"
                | "fs"
                | "php"
                | "rb"
                | "swift"
                | "dart"
                | "r"
                | "sql"
                | "sh"
                | "bash"
                | "zsh"
                | "fish"
                | "bat"
                | "cmd"
                | "ps1"
                | "psm1"
                | "ini"
                | "cfg"
                | "conf"
                | "config"
                | "properties"
                | "env"
                | "cmake"
                | "proto"
                | "graphql"
                | "gql"
                | "tex"
                | "diff"
                | "patch"
                | "dockerfile"
                | "makefile"
                | "gitignore"
                | "dockerignore"
                | "editorconfig"
        ),
        None => false,
    }
}

fn is_link_scannable_doc(path: &Path) -> bool {
    if is_markdown_doc(path) {
        return true;
    }
    matches!(
        path.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).as_deref(),
        Some("txt")
    )
}

fn is_ignored_dir(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    matches!(
        name.to_lowercase().as_str(),
        "node_modules" | "target" | "dist" | "build" | "__pycache__" | ".git" | ".obsidian"
    )
}

fn build_tree(dir: &Path, depth: usize) -> Option<Vec<FileNode>> {
    if depth > 12 {
        return Some(Vec::new());
    }
    let entries = fs::read_dir(dir).ok()?;
    let mut dirs: Vec<FileNode> = Vec::new();
    let mut files: Vec<FileNode> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if is_ignored_dir(&file_name) {
                continue;
            }
            // Check raw emptiness so newly created folders are visible while pure-asset folders stay clean
            let raw_empty = fs::read_dir(&path)
                .map(|mut rd| rd.next().is_none())
                .unwrap_or(false);
            let children = build_tree(&path, depth + 1).unwrap_or_default();
            if !children.is_empty() || raw_empty {
                dirs.push(FileNode {
                    name: file_name,
                    path: clean_windows_path(&path),
                    is_dir: true,
                    extension: String::new(),
                    children: Some(children),
                });
            }
        } else if is_supported_doc(&path) {
            let ext = if file_name.starts_with('.') {
                file_name.trim_start_matches('.').to_lowercase()
            } else {
                path.extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase()
            };
            files.push(FileNode {
                name: file_name,
                path: clean_windows_path(&path),
                is_dir: false,
                extension: ext,
                children: None,
            });
        }
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs.extend(files);
    Some(dirs)
}

fn decode_bytes(bytes: &[u8]) -> (String, String) {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        if let Ok(s) = std::str::from_utf8(&bytes[3..]) {
            return (s.to_string(), "UTF-8 BOM".to_string());
        }
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return (cow.into_owned(), "UTF-16 LE".to_string());
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return (cow.into_owned(), "UTF-16 BE".to_string());
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return (s.to_string(), "UTF-8".to_string());
    }
    let (cow, _, _) = encoding_rs::GB18030.decode(bytes);
    (cow.into_owned(), "GB18030".to_string())
}

fn extract_file_arg(args: &[String]) -> Option<String> {
    for arg in args.iter().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        let cleaned = arg.trim_matches('"');
        let p = PathBuf::from(cleaned);
        if p.exists() && p.is_file() {
            return Some(clean_windows_path(&normalize_path(cleaned)));
        }
    }
    None
}

#[tauri::command]
fn get_startup_file(state: State<'_, StartupState>) -> Option<String> {
    state.initial_file.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
fn read_dir_tree(root: String) -> Result<Vec<FileNode>, String> {
    let root_path = normalize_path(&root);
    if !root_path.exists() || !root_path.is_dir() {
        return Err(format!("文件夹不存在: {}", root));
    }
    build_tree(&root_path, 0).ok_or_else(|| format!("无法读取文件夹: {}", root))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStat {
    pub exists: bool,
    pub size: u64,
    pub modified_ms: u64,
}

#[tauri::command]
fn path_exists(path: String) -> bool {
    PathBuf::from(path).exists()
}

#[tauri::command]
fn get_file_stat(path: String) -> FileStat {
    let p = PathBuf::from(&path);
    match fs::metadata(&p) {
        Ok(meta) if meta.is_file() => {
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            FileStat {
                exists: true,
                size: meta.len(),
                modified_ms,
            }
        }
        _ => FileStat {
            exists: false,
            size: 0,
            modified_ms: 0,
        },
    }
}

#[tauri::command]
fn read_text_file(path: String) -> Result<FileContent, String> {
    let p = normalize_path(&path);
    let bytes = fs::read(&p).map_err(|e| format!("读取文件失败: {}", e))?;
    let meta = fs::metadata(&p).map_err(|e| format!("读取文件信息失败: {}", e))?;
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let (content, encoding) = decode_bytes(&bytes);
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled.md".to_string());
    let parent_dir = p
        .parent()
        .map(clean_windows_path)
        .unwrap_or_default();

    Ok(FileContent {
        path: clean_windows_path(&p),
        name,
        parent_dir,
        content,
        encoding,
        size: meta.len(),
        modified_ms,
    })
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        }
    }
    fs::write(&p, content.as_bytes()).map_err(|e| format!("保存文件失败: {}", e))
}

#[tauri::command]
fn create_file(path: String, content: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if p.exists() {
        return Err("文件已存在".to_string());
    }
    if let Some(parent) = p.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        }
    }
    fs::write(&p, content.as_bytes()).map_err(|e| format!("创建文件失败: {}", e))?;
    Ok(clean_windows_path(&normalize_path(&path)))
}

#[tauri::command]
fn create_folder(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if p.exists() {
        return Err("文件夹已存在".to_string());
    }
    fs::create_dir_all(&p).map_err(|e| format!("创建文件夹失败: {}", e))?;
    Ok(clean_windows_path(&normalize_path(&path)))
}

#[tauri::command]
fn rename_entry(old_path: String, new_path: String) -> Result<String, String> {
    let old_p = PathBuf::from(&old_path);
    let new_p = PathBuf::from(&new_path);
    if !old_p.exists() {
        return Err("源文件不存在".to_string());
    }
    if new_p.exists() {
        return Err("目标名称已存在".to_string());
    }
    fs::rename(&old_p, &new_p).map_err(|e| format!("重命名失败: {}", e))?;
    Ok(clean_windows_path(&normalize_path(&new_path)))
}

fn norm_win_key(p: &Path) -> String {
    clean_windows_path(p)
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("创建目标目录失败: {}", e))?;
    for entry in fs::read_dir(src).map_err(|e| format!("读取源目录失败: {}", e))? {
        let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
        let src_child = entry.path();
        let dst_child = dst.join(entry.file_name());
        if src_child.is_dir() {
            copy_dir_recursive(&src_child, &dst_child)?;
        } else {
            fs::copy(&src_child, &dst_child)
                .map_err(|e| format!("复制文件失败: {}", e))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn move_entries(sources: Vec<String>, target_dir: String) -> Result<MoveEntriesResult, String> {
    let target_p = normalize_path(&target_dir);
    if !target_p.exists() || !target_p.is_dir() {
        return Err("目标目录不存在或不是有效文件夹".to_string());
    }
    let target_key = norm_win_key(&target_p);

    // Deduplicate and prune items already nested inside another selected directory
    let mut normalized: Vec<(PathBuf, String, bool)> = Vec::new();
    for raw in sources {
        let p = normalize_path(&raw);
        let key = norm_win_key(&p);
        if key.is_empty() || normalized.iter().any(|(_, k, _)| k == &key) {
            continue;
        }
        let is_dir = p.is_dir();
        normalized.push((p, key, is_dir));
    }
    normalized.sort_by_key(|(_, k, _)| k.len());

    let mut effective: Vec<(PathBuf, String, bool)> = Vec::new();
    for (p, key, is_dir) in normalized {
        let covered_by_parent = effective.iter().any(|(_, pk, p_is_dir)| {
            *p_is_dir && key.starts_with(&format!("{}\\", pk))
        });
        if !covered_by_parent {
            effective.push((p, key, is_dir));
        }
    }

    let mut moved: Vec<MovedEntry> = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    let mut failed: Vec<MoveFailure> = Vec::new();

    for (src_p, src_key, is_dir) in effective {
        let clean_src = clean_windows_path(&src_p);
        let file_name = match src_p.file_name().and_then(|n| n.to_str()) {
            Some(n) if !n.is_empty() => n.to_string(),
            _ => {
                failed.push(MoveFailure {
                    path: clean_src.clone(),
                    name: clean_src,
                    reason: "无法解析源文件名".to_string(),
                });
                continue;
            }
        };

        if !src_p.exists() {
            failed.push(MoveFailure {
                path: clean_src,
                name: file_name,
                reason: "源文件或文件夹不存在".to_string(),
            });
            continue;
        }

        if is_dir
            && (target_key == src_key
                || target_key.starts_with(&format!("{}\\", src_key)))
        {
            failed.push(MoveFailure {
                path: clean_src,
                name: file_name,
                reason: "不能将文件夹移动到自身或其子文件夹中".to_string(),
            });
            continue;
        }

        let dest_p = target_p.join(&file_name);
        let dest_key = norm_win_key(&dest_p);
        if dest_key == src_key {
            skipped.push(clean_src);
            continue;
        }

        if dest_p.exists() {
            failed.push(MoveFailure {
                path: clean_src,
                name: file_name,
                reason: "目标文件夹中已存在同名文件或文件夹".to_string(),
            });
            continue;
        }

        let move_res = match fs::rename(&src_p, &dest_p) {
            Ok(()) => Ok(()),
            Err(rename_err) => {
                // Fallback for cross-volume moves on Windows (copy then remove)
                let copy_res = if is_dir {
                    copy_dir_recursive(&src_p, &dest_p)
                } else {
                    fs::copy(&src_p, &dest_p)
                        .map(|_| ())
                        .map_err(|e| format!("跨磁盘复制失败: {}", e))
                };
                match copy_res {
                    Ok(()) => {
                        let rm_res = if is_dir {
                            fs::remove_dir_all(&src_p)
                        } else {
                            fs::remove_file(&src_p)
                        };
                        rm_res.map_err(|e| format!("已复制到目标位置，但清理源文件失败: {}", e))
                    }
                    Err(_) => Err(format!("移动失败: {}", rename_err)),
                }
            }
        };

        match move_res {
            Ok(()) => {
                moved.push(MovedEntry {
                    old_path: clean_src,
                    new_path: clean_windows_path(&dest_p),
                    is_dir,
                });
            }
            Err(reason) => {
                failed.push(MoveFailure {
                    path: clean_src,
                    name: file_name,
                    reason,
                });
            }
        }
    }

    Ok(MoveEntriesResult {
        moved,
        skipped,
        failed,
    })
}

#[tauri::command]
fn delete_entry(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Ok(());
    }
    if p.is_dir() {
        fs::remove_dir_all(&p).map_err(|e| format!("删除文件夹失败: {}", e))
    } else {
        fs::remove_file(&p).map_err(|e| format!("删除文件失败: {}", e))
    }
}

#[tauri::command]
fn search_workspace(
    root: String,
    query: String,
    case_sensitive: bool,
) -> Result<Vec<SearchFileResult>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let root_path = normalize_path(&root);
    let q_cmp = if case_sensitive {
        q.to_string()
    } else {
        q.to_lowercase()
    };

    let mut results = Vec::new();
    for entry in WalkDir::new(&root_path)
        .max_depth(12)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() {
                !is_ignored_dir(&name)
            } else {
                !name.starts_with('.') || is_supported_dotfile(&name)
            }
        })
        .flatten()
    {
        if results.len() >= 150 {
            break;
        }
        let path = entry.path();
        if !path.is_file() || !is_supported_doc(path) {
            continue;
        }
        let bytes = match fs::read(path) {
            Ok(b) => b,
            Err(_) => continue,
        };
        let (content, _) = decode_bytes(&bytes);
        let mut file_matches = Vec::new();
        for (idx, line_str) in content.lines().enumerate() {
            if file_matches.len() >= 30 {
                break;
            }
            let hay = if case_sensitive {
                line_str.to_string()
            } else {
                line_str.to_lowercase()
            };
            if let Some(pos) = hay.find(&q_cmp) {
                // Convert byte indices carefully to character indices for JS substring safety
                let char_start = hay[..pos].chars().count();
                let char_len = q_cmp.chars().count();
                file_matches.push(SearchMatch {
                    line: idx + 1,
                    text: line_str.chars().take(240).collect(),
                    match_start: char_start,
                    match_end: char_start + char_len,
                });
            }
        }
        if !file_matches.is_empty() {
            let full_path = clean_windows_path(path);
            let rel_path = path
                .strip_prefix(&root_path)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| full_path.clone());
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            results.push(SearchFileResult {
                path: full_path,
                name,
                rel_path,
                matches: file_matches,
            });
        }
    }
    Ok(results)
}

#[tauri::command]
fn save_pasted_image(
    doc_path: String,
    assets_dir: String,
    file_name: String,
    base64_data: String,
) -> Result<String, String> {
    let doc_p = PathBuf::from(&doc_path);
    let parent = doc_p
        .parent()
        .ok_or_else(|| "当前文档尚未保存，请先保存文档后再粘贴图片".to_string())?;
    let clean_dir = assets_dir.trim().trim_matches('/').trim_matches('\\');
    let target_dir = if clean_dir.is_empty() || clean_dir == "." {
        parent.to_path_buf()
    } else {
        parent.join(clean_dir)
    };
    if !target_dir.exists() {
        fs::create_dir_all(&target_dir).map_err(|e| format!("创建图片目录失败: {}", e))?;
    }

    let raw_b64 = match base64_data.split_once(',') {
        Some((_, b)) => b,
        None => base64_data.as_str(),
    };
    let bytes = BASE64
        .decode(raw_b64.trim())
        .map_err(|e| format!("图片解码失败: {}", e))?;

    let target_file = target_dir.join(&file_name);
    fs::write(&target_file, &bytes).map_err(|e| format!("写入图片失败: {}", e))?;

    let rel_markdown = if clean_dir.is_empty() || clean_dir == "." {
        file_name
    } else {
        format!("{}/{}", clean_dir.replace('\\', "/"), file_name)
    };
    Ok(rel_markdown)
}

fn percent_decode_simple(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

#[tauri::command]
fn read_local_asset_base64(
    doc_path: Option<String>,
    workspace_root: Option<String>,
    asset_path: String,
) -> Result<String, String> {
    let decoded = percent_decode_simple(asset_path.trim().trim_matches('"').trim_matches('\''));
    let stripped = decoded
        .strip_prefix("file:///")
        .or_else(|| decoded.strip_prefix("file://"))
        .unwrap_or(&decoded);

    let candidate = PathBuf::from(stripped);
    let resolved = if candidate.is_absolute() && candidate.exists() {
        candidate
    } else if let Some(dp) = doc_path.as_deref() {
        let base = Path::new(dp).parent().unwrap_or_else(|| Path::new("."));
        let p1 = base.join(stripped);
        if p1.exists() {
            p1
        } else if let Some(wr) = workspace_root.as_deref() {
            let p2 = Path::new(wr).join(stripped);
            if p2.exists() {
                p2
            } else {
                return Err(format!("找不到本地资源: {}", asset_path));
            }
        } else {
            return Err(format!("找不到本地资源: {}", asset_path));
        }
    } else if let Some(wr) = workspace_root.as_deref() {
        let p2 = Path::new(wr).join(stripped);
        if p2.exists() {
            p2
        } else {
            return Err(format!("找不到本地资源: {}", asset_path));
        }
    } else {
        return Err(format!("找不到本地资源: {}", asset_path));
    };

    let bytes = fs::read(&resolved).map_err(|e| format!("读取资源失败: {}", e))?;
    let ext = resolved
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        _ => "application/octet-stream",
    };

    Ok(format!("data:{};base64,{}", mime, BASE64.encode(bytes)))
}

#[tauri::command]
fn scan_workspace_links(root: String) -> Result<WorkspaceGraph, String> {
    let root_path = normalize_path(&root);
    let mut nodes: Vec<GraphNode> = Vec::new();
    let mut by_stem: HashMap<String, String> = HashMap::new();
    let mut by_rel_no_ext: HashMap<String, String> = HashMap::new();
    let mut by_name: HashMap<String, String> = HashMap::new();
    let mut doc_paths: Vec<PathBuf> = Vec::new();

    for entry in WalkDir::new(&root_path)
        .max_depth(12)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() {
                !is_ignored_dir(&name)
            } else {
                !name.starts_with('.') || is_supported_dotfile(&name)
            }
        })
        .flatten()
    {
        let path = entry.path();
        if !path.is_file() || !is_link_scannable_doc(path) {
            continue;
        }
        let full = clean_windows_path(path);
        let rel = path
            .strip_prefix(&root_path)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| full.clone());
        let stem = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let file_name = path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        let rel_no_ext = rel
            .strip_suffix(&format!(".{}", ext))
            .unwrap_or(&rel)
            .to_lowercase();

        by_stem.entry(stem.to_lowercase()).or_insert_with(|| full.clone());
        by_name
            .entry(file_name.to_lowercase())
            .or_insert_with(|| full.clone());
        by_rel_no_ext.insert(rel_no_ext, full.clone());

        nodes.push(GraphNode {
            id: full,
            name: stem,
            rel_path: rel,
            extension: ext,
            exists: true,
        });
        doc_paths.push(path.to_path_buf());
    }

    let wiki_re = Regex::new(r"\[\[([^\[\]]+)\]\]").map_err(|e| e.to_string())?;
    let md_link_re = Regex::new(r"\[[^\]]+\]\(([^)\s]+)").map_err(|e| e.to_string())?;
    let mut edges: Vec<GraphEdge> = Vec::new();
    let mut unresolved_nodes: HashMap<String, GraphNode> = HashMap::new();

    for path in doc_paths {
        let bytes = match fs::read(&path) {
            Ok(b) => b,
            Err(_) => continue,
        };
        let (content, _) = decode_bytes(&bytes);
        let source_id = clean_windows_path(&path);
        let source_parent = path.parent().unwrap_or(&root_path);
        let mut in_fence = false;

        for (idx, line) in content.lines().enumerate() {
            let trimmed = line.trim_start();
            if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
                in_fence = !in_fence;
                continue;
            }
            if in_fence {
                continue;
            }
            // 1. Obsidian [[wikilinks]]
            for cap in wiki_re.captures_iter(line) {
                let inner = cap.get(1).map(|m| m.as_str()).unwrap_or("").trim();
                if inner.is_empty() {
                    continue;
                }
                let before_alias = inner.split('|').next().unwrap_or(inner).trim();
                let (raw_target_part, heading) = match before_alias.split_once('#') {
                    Some((t, h)) => (t.trim(), Some(h.trim().to_string())),
                    None => (before_alias, None),
                };
                if raw_target_part.is_empty() {
                    continue;
                }
                let key = raw_target_part.replace('\\', "/").to_lowercase();
                let key_no_md = key
                    .strip_suffix(".md")
                    .or_else(|| key.strip_suffix(".markdown"))
                    .or_else(|| key.strip_suffix(".txt"))
                    .unwrap_or(&key);

                let resolved_target = by_rel_no_ext
                    .get(key_no_md)
                    .or_else(|| by_stem.get(key_no_md))
                    .or_else(|| by_name.get(&key))
                    .cloned();

                let (target_id, resolved) = match resolved_target {
                    Some(t) => (t, true),
                    None => {
                        let virtual_id = format!("unresolved::{}", raw_target_part);
                        unresolved_nodes
                            .entry(virtual_id.clone())
                            .or_insert_with(|| GraphNode {
                                id: virtual_id.clone(),
                                name: raw_target_part.to_string(),
                                rel_path: raw_target_part.to_string(),
                                extension: "md".to_string(),
                                exists: false,
                            });
                        (virtual_id, false)
                    }
                };

                edges.push(GraphEdge {
                    source: source_id.clone(),
                    target: target_id,
                    raw_target: raw_target_part.to_string(),
                    heading,
                    line: idx + 1,
                    snippet: line.chars().take(180).collect(),
                    resolved,
                });
            }

            // 2. Standard Markdown relative doc links: [label](./doc.md)
            for cap in md_link_re.captures_iter(line) {
                let full_match = cap.get(0).unwrap();
                // Skip image syntax ![alt](src)
                if full_match.start() > 0 && line.as_bytes()[full_match.start() - 1] == b'!' {
                    continue;
                }
                let raw_href = cap.get(1).map(|m| m.as_str()).unwrap_or("").trim();
                if raw_href.is_empty()
                    || raw_href.starts_with('#')
                    || raw_href.starts_with("http://")
                    || raw_href.starts_with("https://")
                    || raw_href.starts_with("mailto:")
                    || raw_href.starts_with("data:")
                {
                    continue;
                }
                let decoded_href = percent_decode_simple(raw_href);
                let (file_part, heading) = match decoded_href.split_once('#') {
                    Some((f, h)) => (f.trim(), Some(h.trim().to_string())),
                    None => (decoded_href.as_str(), None),
                };
                if file_part.is_empty() {
                    continue;
                }
                let lower = file_part.to_lowercase();
                if !(lower.ends_with(".md")
                    || lower.ends_with(".markdown")
                    || lower.ends_with(".mdown")
                    || lower.ends_with(".mkd")
                    || lower.ends_with(".txt"))
                {
                    continue;
                }
                let candidate = source_parent.join(file_part);
                let resolved_target = if candidate.exists() {
                    Some(clean_windows_path(&normalize_path(&candidate.to_string_lossy())))
                } else {
                    let key = file_part
                        .trim_start_matches("./")
                        .replace('\\', "/")
                        .to_lowercase();
                    let key_no_ext = key
                        .strip_suffix(".md")
                        .or_else(|| key.strip_suffix(".markdown"))
                        .or_else(|| key.strip_suffix(".txt"))
                        .unwrap_or(&key);
                    by_rel_no_ext
                        .get(key_no_ext)
                        .or_else(|| by_name.get(&key))
                        .or_else(|| by_stem.get(key_no_ext))
                        .cloned()
                };

                let raw_stem = Path::new(file_part)
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| file_part.to_string());

                let (target_id, resolved) = match resolved_target {
                    Some(t) => (t, true),
                    None => {
                        let virtual_id = format!("unresolved::{}", raw_stem);
                        unresolved_nodes
                            .entry(virtual_id.clone())
                            .or_insert_with(|| GraphNode {
                                id: virtual_id.clone(),
                                name: raw_stem.clone(),
                                rel_path: file_part.to_string(),
                                extension: "md".to_string(),
                                exists: false,
                            });
                        (virtual_id, false)
                    }
                };

                edges.push(GraphEdge {
                    source: source_id.clone(),
                    target: target_id,
                    raw_target: raw_stem,
                    heading,
                    line: idx + 1,
                    snippet: line.chars().take(180).collect(),
                    resolved,
                });
            }
        }
    }

    nodes.extend(unresolved_nodes.into_values());
    Ok(WorkspaceGraph { nodes, edges })
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let clean = clean_windows_path(&normalize_path(&path));
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", clean))
            .spawn()
            .map_err(|e| format!("无法打开资源管理器: {}", e))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("仅支持 Windows 平台".to_string())
    }
}

#[tauri::command]
fn register_file_association(extensions: Vec<String>) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let exe_path = std::env::current_exe()
            .map_err(|e| format!("无法获取程序路径: {}", e))?;
        let exe_str = clean_windows_path(&exe_path);
        let prog_id = "MarkdownVision.Document";

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let classes = hkcu
            .open_subkey_with_flags("Software\\Classes", KEY_WRITE)
            .map_err(|e| format!("打开注册表失败: {}", e))?;

        let (prog_key, _) = classes
            .create_subkey(prog_id)
            .map_err(|e| format!("创建 ProgID 失败: {}", e))?;
        prog_key
            .set_value("", &"MarkdownVision Document")
            .map_err(|e| e.to_string())?;

        let (icon_key, _) = prog_key
            .create_subkey("DefaultIcon")
            .map_err(|e| e.to_string())?;
        icon_key
            .set_value("", &format!("\"{}\",0", exe_str))
            .map_err(|e| e.to_string())?;

        let (cmd_key, _) = prog_key
            .create_subkey("shell\\open\\command")
            .map_err(|e| e.to_string())?;
        cmd_key
            .set_value("", &format!("\"{}\" \"%1\"", exe_str))
            .map_err(|e| e.to_string())?;

        let mut registered = Vec::new();
        for ext in extensions {
            let clean_ext = if ext.starts_with('.') {
                ext.to_lowercase()
            } else {
                format!(".{}", ext.to_lowercase())
            };
            let (ext_key, _) = classes
                .create_subkey(&clean_ext)
                .map_err(|e| format!("注册 {} 失败: {}", clean_ext, e))?;
            ext_key
                .set_value("", &prog_id)
                .map_err(|e| e.to_string())?;
            let (open_with, _) = ext_key
                .create_subkey("OpenWithProgids")
                .map_err(|e| e.to_string())?;
            let _ = open_with.set_value(prog_id, &"");
            registered.push(clean_ext);
        }

        // Notify Windows Explorer to refresh file associations immediately
        unsafe {
            use windows_sys::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
            SHChangeNotify(
                SHCNE_ASSOCCHANGED as i32,
                SHCNF_IDLIST,
                std::ptr::null(),
                std::ptr::null(),
            );
        }

        return Ok(format!(
            "已成功为当前用户注册双击关联：{}（若系统仍弹默认应用提示，请在“打开方式”中勾选 MarkdownVision 为始终使用）",
            registered.join(", ")
        ));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = extensions;
        Err("仅支持 Windows 平台".to_string())
    }
}

fn resolve_log_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let portable_dir = exe_dir.join("logs");
            if fs::create_dir_all(&portable_dir).is_ok() {
                let candidate = portable_dir.join("markdown-vision.log");
                if OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&candidate)
                    .is_ok()
                {
                    return Ok(candidate);
                }
            }
        }
    }

    let fallback_dir = app
        .path()
        .app_log_dir()
        .map_err(|e| format!("无法获取日志目录: {}", e))?;
    fs::create_dir_all(&fallback_dir).map_err(|e| format!("创建日志目录失败: {}", e))?;
    Ok(fallback_dir.join("markdown-vision.log"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewportScreenBounds {
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
}

#[tauri::command]
fn get_viewport_screen_bounds(
    window: tauri::WebviewWindow,
    client_x: Option<f64>,
    client_y: Option<f64>,
) -> Result<ViewportScreenBounds, String> {
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let win_pos = window
        .inner_position()
        .map_err(|e| format!("无法获取窗口位置: {}", e))?;
    let win_size = window
        .inner_size()
        .map_err(|e| format!("无法获取窗口尺寸: {}", e))?;

    let vw = (win_size.width as f64) / scale;
    let vh = (win_size.height as f64) / scale;

    // Pick the monitor containing the click point (supports windows straddling displays),
    // falling back to window.current_monitor().
    let target_monitor = {
        let click_phys = match (client_x, client_y) {
            (Some(cx), Some(cy)) => Some((
                win_pos.x + (cx * scale).round() as i32,
                win_pos.y + (cy * scale).round() as i32,
            )),
            _ => None,
        };
        let mut matched = None;
        if let (Some((px, py)), Ok(monitors)) = (click_phys, window.available_monitors()) {
            for m in monitors {
                let mp = m.position();
                let ms = m.size();
                if px >= mp.x
                    && px < mp.x + ms.width as i32
                    && py >= mp.y
                    && py < mp.y + ms.height as i32
                {
                    matched = Some(m);
                    break;
                }
            }
        }
        match matched {
            Some(m) => Some(m),
            None => window.current_monitor().ok().flatten(),
        }
    };

    if let Some(monitor) = target_monitor {
        let work = monitor.work_area();
        let wa_left = work.position.x;
        let wa_top = work.position.y;
        let wa_right = wa_left + work.size.width as i32;
        let wa_bottom = wa_top + work.size.height as i32;

        let min_x = ((wa_left - win_pos.x).max(0) as f64) / scale;
        let min_y = ((wa_top - win_pos.y).max(0) as f64) / scale;
        let max_x = (((wa_right - win_pos.x).min(win_size.width as i32)) as f64) / scale;
        let max_y = (((wa_bottom - win_pos.y).min(win_size.height as i32)) as f64) / scale;

        if max_x - min_x > 80.0 && max_y - min_y > 80.0 {
            return Ok(ViewportScreenBounds {
                min_x,
                min_y,
                max_x,
                max_y,
            });
        }
    }

    Ok(ViewportScreenBounds {
        min_x: 0.0,
        min_y: 0.0,
        max_x: vw,
        max_y: vh,
    })
}

#[tauri::command]
fn get_log_file_path(app: tauri::AppHandle) -> Result<String, String> {
    let p = resolve_log_file_path(&app)?;
    Ok(clean_windows_path(&p))
}

#[tauri::command]
fn append_app_log(
    app: tauri::AppHandle,
    level: String,
    source: String,
    message: String,
    detail: Option<String>,
) -> Result<String, String> {
    let log_path = resolve_log_file_path(&app)?;

    // Rotate log file if it grows above 2 MB
    if let Ok(meta) = fs::metadata(&log_path) {
        if meta.len() > 2 * 1024 * 1024 {
            let backup_path = log_path.with_file_name("markdown-vision.prev.log");
            let _ = fs::remove_file(&backup_path);
            let _ = fs::rename(&log_path, &backup_path);
        }
    }

    let ts = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
    let clean_level = level.trim().to_uppercase();
    let clean_source = source.replace(['\r', '\n'], " ");
    let clean_msg = message.replace(['\r', '\n'], " \\n ");
    let line = match detail {
        Some(d) if !d.trim().is_empty() => {
            let clean_detail = d.replace(['\r', '\n'], " \\n ");
            format!(
                "[{}] [{}] [{}] {} | {}\n",
                ts, clean_level, clean_source, clean_msg, clean_detail
            )
        }
        _ => format!("[{}] [{}] [{}] {}\n", ts, clean_level, clean_source, clean_msg),
    };

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|e| format!("打开日志文件失败: {}", e))?;
    file.write_all(line.as_bytes())
        .map_err(|e| format!("写入日志失败: {}", e))?;

    Ok(clean_windows_path(&log_path))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let initial_file = extract_file_arg(&args);

    tauri::Builder::default()
        .manage(StartupState {
            initial_file: Mutex::new(initial_file),
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(file_path) = extract_file_arg(&argv) {
                let _ = app.emit("open-file-from-os", file_path);
            }
        }))
        .invoke_handler(tauri::generate_handler![
            get_startup_file,
            path_exists,
            get_file_stat,
            read_dir_tree,
            read_text_file,
            write_text_file,
            create_file,
            create_folder,
            rename_entry,
            move_entries,
            delete_entry,
            search_workspace,
            save_pasted_image,
            read_local_asset_base64,
            scan_workspace_links,
            reveal_in_explorer,
            register_file_association,
            append_app_log,
            get_log_file_path,
            get_viewport_screen_bounds
        ])
        .run(tauri::generate_context!())
        .expect("error while running MarkdownVision");
}
