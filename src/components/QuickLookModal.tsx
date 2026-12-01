import { useEffect } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { ExternalLink, X } from "lucide-react";
import { FilePreview, formatBytes, formatDate } from "../types";
import { MacFileSvg, MacFolderSvg } from "./MacIcons";

export function QuickLookModal({
  preview,
  onClose,
}: {
  preview: FilePreview;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " ") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const assetUrl = convertFileSrc(preview.path);

  return (
    <div className="quicklook-backdrop" onClick={onClose}>
      <div className="quicklook-modal" onClick={(e) => e.stopPropagation()}>
        <div className="quicklook-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>{preview.name}</span>
            <span style={{ fontSize: 11, opacity: 0.6, fontWeight: 400 }}>
              {preview.kind} · {formatBytes(preview.size)}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="tb-btn"
              onClick={() => invoke("open_item", { path: preview.path })}
              title="Открыть в программе по умолчанию"
            >
              <ExternalLink size={14} />
              <span>Открыть</span>
            </button>
            <button className="tb-btn" onClick={onClose} title="Закрыть (Space / Esc)">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="quicklook-body">
          {preview.preview_type === "image" && (
            <img
              src={assetUrl}
              alt={preview.name}
              style={{
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
                borderRadius: 8,
              }}
            />
          )}

          {preview.preview_type === "text" && (
            <div className="quicklook-code">
              {preview.text_content ?? ""}
              {preview.truncated && (
                <div style={{ marginTop: 12, opacity: 0.6 }}>
                  … Предпросмотр ограничен первыми 256 КБ …
                </div>
              )}
            </div>
          )}

          {preview.preview_type === "pdf" && (
            <iframe
              src={assetUrl}
              title={preview.name}
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                borderRadius: 8,
                background: "#fff",
              }}
            />
          )}

          {preview.preview_type === "video" && (
            <video
              src={assetUrl}
              controls
              autoPlay
              style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 8 }}
            />
          )}

          {preview.preview_type === "audio" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
              <MacFileSvg ext={preview.name.split(".").pop() || "mp3"} size={84} />
              <div style={{ fontWeight: 600 }}>{preview.name}</div>
              <audio src={assetUrl} controls autoPlay style={{ width: 340 }} />
            </div>
          )}

          {(preview.preview_type === "binary" || preview.preview_type === "dir") && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
                textAlign: "center",
              }}
            >
              {preview.preview_type === "dir" ? (
                <MacFolderSvg size={92} />
              ) : (
                <MacFileSvg ext={preview.name.split(".").pop() || ""} size={92} />
              )}
              <div style={{ fontSize: 16, fontWeight: 600 }}>{preview.name}</div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                {preview.kind} · {preview.preview_type === "dir" ? "Папка" : formatBytes(preview.size)}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 460 }}>
                <div>Изменён: {formatDate(preview.modified_ms)}</div>
                <div>Создан: {formatDate(preview.created_ms)}</div>
                <div style={{ marginTop: 4, wordBreak: "break-all" }}>{preview.path}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
