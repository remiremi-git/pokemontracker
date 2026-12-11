import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeRuntimeFile, type UploadTarget } from "./publisher";

export function createFileSystemUploadTarget(targetDir: string): UploadTarget {
  return {
    async upload(files) {
      for (const file of files) {
        const contents = await readFile(file.localPath);
        await writeRuntimeFile(path.join(targetDir, file.name), contents, file.name === "manifest.json");
      }
    },
  };
}
