export interface PageText {
  /** One-based page number in document order. */
  readonly page: number
  readonly text: string
}

export interface Match {
  readonly page: number
  /** Half-open UTF-16 offsets in the NFC page text. */
  readonly start: number
  readonly end: number
  readonly type: 'email' | 'phone' | 'id' | 'date' | 'person'
}

export interface Replacement extends Match {
  readonly placeholder: string
}

export interface PdfReader {
  open(bytes: Uint8Array<ArrayBuffer>): Promise<void>
  read(): Promise<readonly PageText[]>
  /** Release all resources, even if open failed partway through. */
  close(): Promise<void>
}

export interface PdfAdapter extends PdfReader {
  write(plan: readonly Replacement[]): Promise<Uint8Array<ArrayBuffer>>
  verify(bytes: Uint8Array<ArrayBuffer>, plan: readonly Replacement[]): Promise<void>
}
