"use client";

import { AttachButton, DropZone, PendingFiles, type AttachmentsState } from "./attachments";
import { DictateButton } from "./dictation";
import { IconEnter } from "./icons";

/** The chat input: text, dictation, files, Enter to send. */
export function MessageBox({
  value,
  onChange,
  onSubmit,
  placeholder,
  attach,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  placeholder: string;
  attach: AttachmentsState;
  disabled?: boolean;
}) {
  const can = !disabled && !attach.uploading && (!!value.trim() || attach.ids.length > 0);
  return (
    <DropZone state={attach}>
      <div className="card p-2.5 pl-4">
        <div className="flex items-end gap-3">
          <textarea
            autoFocus
            rows={1}
            className="ui max-h-48 min-h-[2.4rem] flex-1 resize-none bg-transparent py-2 text-[0.95rem] outline-none placeholder:text-[var(--faint)]"
            placeholder={placeholder}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (can) onSubmit();
              }
            }}
          />
          <DictateButton value={value} onChange={onChange} compact />
          <AttachButton state={attach} label="File" />
          <button className="btn btn-primary h-10 w-10 !p-0" disabled={!can} onClick={onSubmit} title={disabled ? "Wait a moment — a background result is being added" : "Send (Enter)"}>
            <IconEnter size={18} />
          </button>
        </div>
        {(attach.files.length > 0 || attach.error) && (
          <div className="pb-1 pt-2">
            <PendingFiles state={attach} />
          </div>
        )}
      </div>
    </DropZone>
  );
}
