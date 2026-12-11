import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fetchAllAbilitiesFromNotion, fetchAllMovesFromNotion } from "./fetchers";
import type { NotionSyncConfig } from "./notion-client";
import type { PublishedRuntimeData, RuntimeDataManifest } from "./runtime-schema";

export type PublishOutputOptions = {
  outputDir: string;
  publicBaseUrl: string;
  version?: string;
  updatedAt?: string;
};

type PublishedFile = { name: string; localPath: string; contentType: string };
export type UploadTarget = { upload: (files: PublishedFile[]) => Promise<void> };

export function makeTimestampVersion(date = new Date()): string {
  return date.toISOString().replace(/[-:.]/g, "").replace("T", "-");
}

function datasetPath(version: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(version)) throw new Error("Invalid dataset version");
  return "versions/" + version;
}

export function buildManifest(params: {
  version: string;
  updatedAt: string;
  publicBaseUrl: string;
}): RuntimeDataManifest {
  const base = params.publicBaseUrl.replace(/\/$/, "") + "/" + datasetPath(params.version);
  return {
    version: params.version,
    updatedAt: params.updatedAt,
    urls: { moves: base + "/moves.json", abilities: base + "/abilities.json" },
  };
}

export async function buildPublishedRuntimeData(
  config: NotionSyncConfig,
  options: Pick<PublishOutputOptions, "publicBaseUrl" | "version" | "updatedAt">,
): Promise<PublishedRuntimeData> {
  const updatedAt = options.updatedAt ?? new Date().toISOString();
  const version = options.version ?? makeTimestampVersion(new Date(updatedAt));
  const [moves, abilities] = await Promise.all([
    fetchAllMovesFromNotion(config),
    fetchAllAbilitiesFromNotion(config),
  ]);
  return {
    manifest: buildManifest({ version, updatedAt, publicBaseUrl: options.publicBaseUrl }),
    moves: { version, updatedAt, moves },
    abilities: { version, updatedAt, abilities },
  };
}

// Put the replacement in the destination directory so publishing the name is atomic.
export async function writeRuntimeFile(destination: string, content: Uint8Array, replace: boolean) {
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, content, { flag: "wx" });
    if (replace) {
      await rename(temporary, destination);
      return;
    }
    try {
      await link(temporary, destination);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const existing = await readFile(destination);
      if (!existing.equals(content)) throw new Error("This dataset version already contains different data");
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function writePublishedRuntimeData(
  data: PublishedRuntimeData,
  outputDir: string,
): Promise<PublishedFile[]> {
  const { version, updatedAt } = data.manifest;
  if (!Number.isFinite(Date.parse(updatedAt)) ||
      data.moves.version !== version || data.abilities.version !== version ||
      data.moves.updatedAt !== updatedAt || data.abilities.updatedAt !== updatedAt ||
      !data.moves.moves.length || !data.abilities.abilities.length) {
    throw new Error("The published catalogs must contain a complete matching version");
  }
  const relative = datasetPath(version);
  const files = [
    { name: relative + "/moves.json", payload: data.moves },
    { name: relative + "/abilities.json", payload: data.abilities },
    { name: relative + "/manifest.json", payload: data.manifest },
  ];
  for (const file of files) {
    await writeRuntimeFile(
      path.join(outputDir, file.name), Buffer.from(JSON.stringify(file.payload, null, 2) + "\n"),
      false,
    );
  }
  await writeRuntimeFile(
    path.join(outputDir, "manifest.json"),
    Buffer.from(JSON.stringify(data.manifest, null, 2) + "\n"),
    true,
  );
  return files.map(({ name }) => ({
    name: name.endsWith("/manifest.json") ? "manifest.json" : name,
    localPath: path.join(outputDir, name),
    contentType: "application/json",
  }));
}

export async function publishRuntimeData(params: {
  notion: NotionSyncConfig;
  output: PublishOutputOptions;
  uploadTarget?: UploadTarget;
}): Promise<PublishedRuntimeData> {
  const data = await buildPublishedRuntimeData(params.notion, params.output);
  const files = await writePublishedRuntimeData(data, params.output.outputDir);
  if (params.uploadTarget) {
    await params.uploadTarget.upload(files.slice(0, -1));
    await params.uploadTarget.upload(files.slice(-1));
  }
  return data;
}
