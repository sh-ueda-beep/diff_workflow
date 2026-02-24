import { useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACCEPTED_MIME_TYPES = ["image/png", "image/jpeg", "image/bmp"];

interface ImageUploadAreaProps {
  file: File | null;
  previewUrl: string | null;
  onFileChange: (file: File | null) => void;
  className?: string;
}

export function ImageUploadArea({
  file,
  previewUrl,
  onFileChange,
  className,
}: ImageUploadAreaProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (!ACCEPTED_MIME_TYPES.includes(selected.type)) {
      setErrorMessage("画像ファイル（PNG, JPEG, BMP）のみアップロードできます");
      onFileChange(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setErrorMessage(null);
    onFileChange(selected);
  };

  const handleRemove = () => {
    setErrorMessage(null);
    onFileChange(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className={cn("flex-1 min-w-0", className)}>
      {previewUrl ? (
        <div className="relative w-full flex flex-col items-center gap-3 p-6">
          <img
            src={previewUrl}
            alt="プレビュー"
            className="w-full max-h-56 object-contain rounded-md border"
          />
          <Button
            variant="destructive"
            size="icon-xs"
            className="absolute top-2 right-2"
            onClick={handleRemove}
          >
            <X className="size-3" />
          </Button>
          <div className="text-xs text-muted-foreground truncate w-full text-center">
            {file?.name}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
            className="w-full"
          >
            <Upload className="size-4" />
            画像を変更
          </Button>
        </div>
      ) : (
        <button
          type="button"
          className="w-full h-[280px] flex flex-col items-center justify-center gap-4 text-muted-foreground hover:border-primary/30 transition-colors cursor-pointer p-6"
          onClick={() => inputRef.current?.click()}
        >
          <div className="flex items-center justify-center size-16 rounded-full bg-muted">
            <Upload className="size-7 text-muted-foreground" />
          </div>
          <span className="text-[15px] font-medium text-foreground/70">クリックして画像を選択</span>
          <span className="text-[13px] text-muted-foreground">またはドラッグ＆ドロップ</span>
          <span className="text-xs font-medium tracking-wider text-muted-foreground">PNG, JPEG, BMP</span>
        </button>
      )}

      {errorMessage && (
        <div className="text-sm text-destructive px-6 pb-4">{errorMessage}</div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/bmp"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
}
