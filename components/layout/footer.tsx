"use client";

import { useEffect, useState } from "react";
import { CloudCheck, CloudUpload, DatabaseZap, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useActiveTenant } from "@/hooks/use-tenant";
import { APP_CONFIG } from "@/lib/config";
import { rootReset } from "@/lib/stores";
import { useUiStore } from "@/lib/stores/ui";
import { DATA_MODE, onSavingChange } from "@/lib/sync/client";

const LIVE = DATA_MODE === "server";

/** Sandbox only: restore the synthetic dataset. Not available on a live hospital. */
export function ResetDemoButton({ size = "sm" }: { size?: "sm" | "default" }) {
  if (LIVE) return null;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size={size}>
          <RotateCcw aria-hidden="true" /> Reset sandbox data
        </Button>
      }
      title="Reset all sandbox data?"
      description="Every change made in this browser (patients, notes, payments, settings) will be replaced with the original synthetic dataset. Your sign-in stays active."
      confirmLabel="Reset data"
      onConfirm={() => {
        void rootReset().then(() => toast.success("Sandbox data restored."));
      }}
    />
  );
}

function SaveStatus() {
  const [saving, setSaving] = useState(false);
  useEffect(() => onSavingChange(setSaving), []);
  return (
    <span className="flex items-center gap-1" role="status" aria-live="polite">
      {saving ? (
        <>
          <CloudUpload className="size-3.5" aria-hidden="true" /> Saving…
        </>
      ) : (
        <>
          <CloudCheck className="text-success size-3.5" aria-hidden="true" /> All changes saved
        </>
      )}
    </span>
  );
}

export function Footer() {
  const tourActive = useUiStore((s) => s.tourActive);
  const startTour = useUiStore((s) => s.startTour);
  const endTour = useUiStore((s) => s.endTour);
  const tenant = useActiveTenant();
  if (LIVE)
    return (
      <footer className="no-print text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs md:px-6">
        <span>
          © {new Date().getFullYear()} {tenant?.name ?? APP_CONFIG.name} · Powered by {APP_CONFIG.name} · Confidential
          patient information
        </span>
        <div className="flex items-center gap-3">
          <SaveStatus />
          <Button variant="ghost" size="sm" onClick={tourActive ? endTour : startTour} aria-pressed={tourActive}>
            <Sparkles aria-hidden="true" /> {tourActive ? "End tour" : "Product tour"}
          </Button>
        </div>
      </footer>
    );
  return (
    <footer className="no-print text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs md:px-6">
      <div className="flex items-center gap-2">
        <Badge variant="outline" className="border-warning/50 text-warning gap-1">
          <DatabaseZap className="size-3" aria-hidden="true" /> Sandbox data
        </Badge>
        <span>All patients, staff and records are synthetic. Do not enter real patient information.</span>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={tourActive ? endTour : startTour} aria-pressed={tourActive}>
          <Sparkles aria-hidden="true" /> {tourActive ? "End guided demo" : "Guided demo"}
        </Button>
        <ResetDemoButton />
      </div>
    </footer>
  );
}
