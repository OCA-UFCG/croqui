"use client";

import { FaFileImage, FaSpinner } from "react-icons/fa";
import { theme } from "@/config/theme";
import { useStore } from "@/lib/store";
import { exportCroquiPng } from "@/lib/exportPng";

interface CroquiButtonProps {
  enabled: boolean;
}

export function CroquiButton({ enabled }: CroquiButtonProps) {
  const results = useStore((s) => s.results);
  const exporting = useStore((s) => s.exporting);
  const setExporting = useStore((s) => s.setExporting);

  const onClick = async () => {
    if (!results) return;
    const statsElement = document.getElementById("croqui-stats-region");
    if (!statsElement) {
      console.warn("Croqui export: stats element not found");
      return;
    }
    try {
      setExporting(true);
      await exportCroquiPng({ results, statsElement });
    } catch (err) {
      console.error("Croqui export failed", err);
      alert("Erro ao exportar o croqui — veja o console.");
    } finally {
      setExporting(false);
    }
  };

  const disabled = !enabled || !results || exporting;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="ui-press"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 16px",
        border: "none",
        borderRadius: theme.radius.md,
        background: disabled ? theme.colors.borderStrong : theme.colors.sage,
        color: "#fff",
        fontSize: 13,
        fontWeight: 600,
        fontFamily: theme.font.ui,
        cursor: disabled ? "not-allowed" : "pointer",
        boxShadow: disabled ? "none" : theme.shadow.sm,
      }}
      title={
        !enabled
          ? "Desenhe um polígono para habilitar a exportação"
          : "Exportar croqui em PNG"
      }
    >
      {exporting ? (
        <>
          <FaSpinner size={13} style={{ animation: "spin 1s linear infinite" }} />
          Gerando…
        </>
      ) : (
        <>
          <FaFileImage size={13} />
          Exportar croqui
        </>
      )}
    </button>
  );
}
