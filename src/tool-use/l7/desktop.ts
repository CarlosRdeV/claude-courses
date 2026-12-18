// The backend: our own wrapper around what drives the desktop (here docker exec + xdotool + ImageMagick).
// One dedicated container per session: no network, no host mounts, no credentials. The API key stays out here.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
export const IMAGE = "plotdesk-desktop";
export const DESKTOP_DIR = "src/tool-use/l7/desktop";

export class DockerDesktop {
  readonly name = `plotdesk-${Date.now()}`;
  private constructor(readonly inject: boolean) {}

  static async start(inject = false) {
    const d = new DockerDesktop(inject);
    await run("docker", [
      "run", "-d", "--rm", "--name", d.name,
      "--network", "none", // reaches no host at all: PlotDesk is local
      "--memory", "512m", "--cpus", "1",
      ...(inject ? ["-e", "PLOTDESK_INJECT=1"] : []),
      IMAGE,
    ]);
    // Wait until the app window is mapped.
    for (let i = 0; i < 40; i++) {
      const r = await d.exec(["xdotool", "search", "--name", "PlotDesk"]).catch(() => "");
      if (r.trim()) return d;
      await new Promise((ok) => setTimeout(ok, 250));
    }
    throw new Error("PlotDesk no arrancó");
  }

  private async exec(args: string[], encoding: "utf8" | "buffer" = "utf8") {
    const { stdout } = await run("docker", ["exec", this.name, ...args], { encoding: encoding as "utf8", maxBuffer: 20 << 20 });
    return stdout;
  }

  async screenshot(): Promise<string> {
    const { stdout } = await run("docker", ["exec", this.name, "import", "-window", "root", "png:-"], { encoding: "buffer", maxBuffer: 20 << 20 });
    return stdout.toString("base64");
  }

  async click(x: number, y: number) {
    await this.exec(["xdotool", "mousemove", String(x), String(y), "click", "1"]);
    await new Promise((ok) => setTimeout(ok, 300)); // let Tk repaint
  }

  async type(text: string) {
    await this.exec(["xdotool", "type", "--delay", "40", "--", text]);
  }

  async exports(): Promise<string[]> {
    const out = await this.exec(["sh", "-c", "ls ~/exports 2>/dev/null || true"]);
    return out.split("\n").filter(Boolean);
  }

  async appLog(): Promise<string> {
    const { stdout } = await run("docker", ["logs", this.name]);
    return stdout;
  }

  async stop() {
    await run("docker", ["rm", "-f", this.name]).catch(() => undefined);
  }
}

export async function build() {
  const { stdout } = await run("docker", ["build", "-t", IMAGE, DESKTOP_DIR], { maxBuffer: 50 << 20 });
  return stdout;
}
