"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import type { DemoState } from "@/demo/schema";
import type { DeliveryCommand } from "@/domain/deliveries";
import { maxDocumentBytes } from "@/domain/documents";

type Proof = NonNullable<DemoState["deliveryProofs"]>[string];

const formatAt = (at: string) =>
  new Date(at).toLocaleString("cs-CZ", {
    timeZone: "Europe/Prague",
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Phone photos are large: scale to ≤1600 px JPEG so they fit the 3 MB document limit. */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 900_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob) return file;
    const name = file.name.replace(/\.[^.]*$/, "") || "foto";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Who took the goods, a note and optional photos for a delivered stop. */
export function ProofPanel({
  stopId,
  orderId,
  proof,
  blocked,
  onRun,
  autoOpen = false,
}: {
  /** Start with the form open (driver just finished the stop) when there is no proof yet. */
  autoOpen?: boolean;
  stopId: string;
  /** Set for order stops: photos are linked to the order's documents. */
  orderId: string | null;
  proof: Proof | undefined;
  blocked: boolean;
  onRun(command: DeliveryCommand): Promise<boolean>;
}) {
  const repository = useDemoRepository();
  const [editing, setEditing] = useState(() => autoOpen && !proof),
    [receivedBy, setReceivedBy] = useState(""),
    [note, setNote] = useState(""),
    [photo, setPhoto] = useState<File | null>(null),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  const uploadId = useRef("");
  const canUpload =
    repository.cloud &&
    !!repository.tenantId &&
    !!repository.selectionVersion &&
    (repository.role === "owner" || repository.role === "operator");
  const documentIds = proof?.documentIds ?? [];
  const open = () => {
    setReceivedBy(proof?.receivedBy ?? "");
    setNote(proof?.note ?? "");
    setPhoto(null);
    setError("");
    setEditing(true);
  };
  const upload = async (file: File) => {
    const ready = await shrinkPhoto(file);
    if (ready.size > maxDocumentBytes)
      throw new Error("Fotka je i po zmenšení větší než 3 MB.");
    // The same id on retry cannot create a duplicate document.
    uploadId.current ||= crypto.randomUUID();
    const form = new FormData();
    form.set("tenantId", repository.tenantId!);
    form.set("selectionVersion", String(repository.selectionVersion));
    form.set("id", uploadId.current);
    form.set("visibility", "members");
    form.set("orderId", orderId ?? "");
    form.set("file", ready);
    const response = await fetch("/api/documents", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(60000),
    });
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    if (!response.ok)
      throw new Error(data.error ?? "Fotku se nepodařilo nahrát.");
    return uploadId.current;
  };
  const save = async () => {
    setError("");
    let ids = documentIds;
    if (photo) {
      setUploading(true);
      try {
        ids = [...ids, await upload(photo)].slice(-5);
      } catch (cause) {
        setError(
          cause instanceof Error && cause.name !== "TimeoutError"
            ? cause.message
            : "Nahrání nebylo potvrzeno. Zkuste to znovu, duplikát nevznikne.",
        );
        return;
      } finally {
        setUploading(false);
      }
    }
    if (
      await onRun({
        kind: "stop-proof",
        stopId,
        receivedBy,
        note,
        documentIds: ids,
      })
    ) {
      uploadId.current = "";
      setEditing(false);
    }
  };
  if (editing)
    return (
      <form
        className="delivery-proof-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <strong>Potvrzení doručení</strong>
        <label>
          Převzal(a)
          <input
            value={receivedBy}
            maxLength={120}
            placeholder="Jméno toho, kdo zboží převzal"
            onChange={(event) => setReceivedBy(event.target.value)}
          />
        </label>
        <label>
          Poznámka
          <textarea
            value={note}
            maxLength={500}
            rows={2}
            placeholder="Např. složeno za domem, chybí 2 ks"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {canUpload ? (
          <label>
            Fotka nebo podepsaný dodací list
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              capture="environment"
              onChange={(event) => {
                uploadId.current = "";
                setPhoto(event.target.files?.[0] ?? null);
              }}
            />
          </label>
        ) : (
          <p className="delivery-muted">
            Fotky jde přikládat po přihlášení do firmy (role vlastník nebo
            operátor).
          </p>
        )}
        {error && (
          <p className="delivery-error" role="alert">
            {error}
          </p>
        )}
        <div className="delivery-form-actions">
          <Button primary type="submit" disabled={blocked || uploading}>
            {uploading ? "Nahrávám fotku…" : "Uložit potvrzení"}
          </Button>
          <Button onClick={() => setEditing(false)}>Zrušit</Button>
        </div>
      </form>
    );
  return (
    <div className="delivery-proof">
      {proof ? (
        <p>
          <strong>Převzal(a):</strong> {proof.receivedBy || "neuvedeno"} ·{" "}
          {formatAt(proof.at)}
          {proof.note && <> · {proof.note}</>}
          {documentIds.length > 0 && (
            <>
              {" · "}
              <Link
                href={
                  orderId
                    ? `/orders/${encodeURIComponent(orderId)}`
                    : "/settings/documents"
                }
              >
                {documentIds.length === 1
                  ? "1 příloha"
                  : documentIds.length < 5
                    ? `${documentIds.length} přílohy`
                    : `${documentIds.length} příloh`}
              </Link>
            </>
          )}
        </p>
      ) : (
        <p className="delivery-muted">Chybí potvrzení, kdo zboží převzal.</p>
      )}
      <div className="delivery-stop-actions">
        <Button disabled={blocked} onClick={open}>
          {proof ? "Upravit potvrzení" : "Doplnit potvrzení"}
        </Button>
        {orderId && (
          <Link
            className="button"
            href={`/deliveries?note=${encodeURIComponent(orderId)}`}
          >
            Dodací list
          </Link>
        )}
      </div>
    </div>
  );
}
