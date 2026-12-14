import type { BusinessRpc } from "@/server/business/repository";
import type { WorkspaceScope } from "@/domain/workspace-access";
import {
  documentDeletedSchema,
  documentDownloadSchema,
  documentListSchema,
  documentSchema,
  type DocumentCommand,
  type DocumentMediaType,
} from "@/domain/documents";
export class DocumentError extends Error {
  constructor(public code: "quota" | "unsupported" | "changed" | "failed") {
    super(code);
  }
}
const classify = (error: unknown) => {
  const m =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  return new DocumentError(
    m.includes("quota exceeded")
      ? "quota"
      : m.includes("Unsupported file")
        ? "unsupported"
        : m.includes("Document changed")
          ? "changed"
          : "failed",
  );
};
export interface DocumentUpload {
  id: string;
  fileName: string;
  mediaType: DocumentMediaType;
  visibility: "members" | "owners";
  orderId: string | null;
  content: Uint8Array;
}
/** Every call carries the reviewed company selection; the database rechecks it with the caller's current role. */
export class DocumentRepository {
  constructor(private rpc: BusinessRpc) {}
  private args(scope: WorkspaceScope) {
    return {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
    };
  }
  async list(
    scope: WorkspaceScope,
    orderId: string | null,
    before: string | null,
    limit: number,
  ) {
    const r = await this.rpc("list_documents", {
      ...this.args(scope),
      order_filter: orderId,
      before_id: before,
      page_size: limit,
    });
    if (r.error) throw Error("Document list unavailable");
    return documentListSchema.parse(r.data);
  }
  async download(scope: WorkspaceScope, id: string) {
    const r = await this.rpc("download_document", {
      ...this.args(scope),
      document: id,
    });
    if (r.error) throw Error("Document unavailable");
    const d = documentDownloadSchema.parse(r.data);
    const bytes = new Uint8Array(Buffer.from(d.content, "base64"));
    if (bytes.byteLength !== d.size) throw Error("Document size mismatch");
    const { content: _content, ...meta } = d;
    void _content;
    return { meta, bytes };
  }
  async upload(scope: WorkspaceScope, upload: DocumentUpload) {
    const r = await this.rpc("mutate_document", {
      ...this.args(scope),
      command: {
        kind: "upload",
        id: upload.id,
        fileName: upload.fileName,
        mediaType: upload.mediaType,
        visibility: upload.visibility,
        orderId: upload.orderId,
        content: Buffer.from(upload.content).toString("base64"),
      },
    });
    if (r.error) throw classify(r.error);
    return documentSchema.parse(r.data);
  }
  async mutate(scope: WorkspaceScope, command: DocumentCommand) {
    const r = await this.rpc("mutate_document", {
      ...this.args(scope),
      command,
    });
    if (r.error) throw classify(r.error);
    return command.kind === "delete"
      ? documentDeletedSchema.parse(r.data)
      : documentSchema.parse(r.data);
  }
}
