import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Injectable } from "@nestjs/common";
import { KitchenImportFailedError } from "../../domain/errors/kitchen.error";
import {
  RecipeSourcePort,
  type RecipeSourcePage,
} from "../../domain/ports/recipe-source.port";

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8_000;

@Injectable()
export class HttpRecipeSourceAdapter extends RecipeSourcePort {
  async fetch(url: string): Promise<RecipeSourcePage> {
    let current = this.parsePublicUrl(url);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await this.assertPublicHost(current);
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent": "HellebuschKitchen/1.0",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          throw new KitchenImportFailedError();
        }
        current = this.parsePublicUrl(new URL(location, current).toString());
        continue;
      }
      if (!response.ok) {
        throw new KitchenImportFailedError();
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength > MAX_BYTES) {
        throw new KitchenImportFailedError(
          "That recipe page is too large to import.",
        );
      }
      const html = buffer.toString("utf8");
      const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
      return {
        url: current.toString(),
        html,
        ...(title ? { title: title.slice(0, 200) } : {}),
      };
    }
    throw new KitchenImportFailedError(
      "That recipe link redirected too many times.",
    );
  }

  private parsePublicUrl(value: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new KitchenImportFailedError("Use an http or https recipe link.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new KitchenImportFailedError("Use an http or https recipe link.");
    }
    if (parsed.username || parsed.password) {
      throw new KitchenImportFailedError("Use an http or https recipe link.");
    }
    return parsed;
  }

  private async assertPublicHost(url: URL): Promise<void> {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local")
    ) {
      throw new KitchenImportFailedError("That recipe link is not allowed.");
    }
    let addresses: string[];
    try {
      addresses = isIP(host)
        ? [host]
        : (await lookup(host, { all: true })).map((entry) => entry.address);
    } catch (error) {
      throw new KitchenImportFailedError(undefined, error);
    }
    if (
      addresses.length === 0 ||
      addresses.some((address) => this.isPrivate(address))
    ) {
      throw new KitchenImportFailedError("That recipe link is not allowed.");
    }
  }

  private isPrivate(address: string): boolean {
    const normalized = address.toLowerCase();
    if (normalized === "::1" || normalized === "0.0.0.0") return true;
    if (
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd")
    ) {
      return true;
    }
    const ipv4 = normalized.startsWith("::ffff:")
      ? normalized.slice(7)
      : normalized;
    if (!isIP(ipv4) || ipv4.includes(":")) return false;
    const parts = ipv4.split(".").map(Number);
    const [a, b] = parts;
    if (a === undefined || b === undefined) return true;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
}
