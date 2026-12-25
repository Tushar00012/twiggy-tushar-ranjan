import Image from "next/image";
import face from "@/public/genie-face.webp";

export default function GenieAvatar({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <Image
      src={face}
      alt=""
      width={size}
      height={size}
      className={`shrink-0 rounded-full ring-2 ring-white shadow-sm ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
