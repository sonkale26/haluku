import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

/** Windows'ta gerçek "Belgeler" klasörünü bulur (OneDrive yönlendirmesi ve Türkçe karakterli yollar dahil). */
export function documentsDir(): string {
  if (process.platform === "win32") {
    try {
      // Çıktıyı Base64 alıyoruz: konsol kod sayfası Türkçe karakterleri bozmasın.
      const script =
        "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('MyDocuments')))";
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        encoding: "ascii",
        windowsHide: true,
        timeout: 8000,
      });
      const decoded = Buffer.from(out.trim(), "base64").toString("utf8").trim();
      if (decoded) return decoded;
    } catch {
      // PowerShell engelliyse kayıt defterine bak.
    }
    try {
      const out = execFileSync(
        "reg",
        ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "Personal"],
        { encoding: "utf8", windowsHide: true, timeout: 5000 },
      );
      const match = /Personal\s+REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(out);
      if (match) {
        const expanded = match[1].trim().replace(/%([^%]+)%/g, (whole, name: string) => process.env[name] ?? whole);
        if (!expanded.includes("%") && /^[\x20-\x7E]+$/.test(expanded)) return expanded;
      }
    } catch {
      // Varsayılana düş.
    }
  }
  return path.join(os.homedir(), "Documents");
}

/** Boş ya da Claude Desktop'ın çözmediği "${...}" değerlerini yok sayar. */
function usable(value: string | undefined): string | null {
  const text = value?.trim();
  return text && !text.includes("${") ? text : null;
}

export function resolveDataDir(value: string | undefined): string {
  const given = usable(value);
  return given ? path.resolve(given) : path.join(documentsDir(), "haluku");
}

export function resolvePort(value: string | undefined): number {
  const given = usable(value);
  const port = given ? Number(given) : NaN;
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 5178;
}
