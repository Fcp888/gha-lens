export type Input = {file:string;source:string}
export const yamlFile = (name:string)=>/\.ya?ml$/i.test(name)

// Reject traversal before removing any folder prefix, including on Windows.
export function safePath(value:string) {
  const path=value.replaceAll('\\','/')
  const parts=path.split('/')
  if (/^(?:\/|[a-z]:)|[\x00-\x1f]|%2[ef]|%5c|\$\{\{/i.test(path) || parts.includes('..')) return ''
  return parts.filter(part=>part && part!=='.').join('/')
}

export function loadedName(file:string) {
  return /^(?:(?:[^/]+\/)?\.github\/workflows\/|workflows\/)?([^/]+\.ya?ml)$/.exec(safePath(file))?.[1]
}

// Preserve subdirectories so nested files cannot impersonate a top-level callee.
export function importEntry(blob:File,path=blob.webkitRelativePath) {
  if (!path) return {blob,file:blob.name}
  const relative=safePath(path)
  if (!relative) throw Error('Invalid file path')
  const file=relative.split('/').length===2 ? blob.name : loadedName(relative) ?? relative
  return {blob,file}
}
export type ImportEntry=ReturnType<typeof importEntry>
export async function dropped(transfer:DataTransfer) {
  const files = [...transfer.files]
  const entries = [...transfer.items].map(i=>i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry=>!!e)
  if (!entries.some(e=>e.isDirectory)) return files.map(f=>importEntry(f))
  const result:ImportEntry[] = []
  let count = 0
  async function collect(entry:FileSystemEntry,path=entry.name) {
    if (++count>5000) throw Error('Directory too large')
    if (entry.isFile && yamlFile(entry.name)) {
      const blob=await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject))
      result.push(importEntry(blob,path))
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject))
        if (!batch.length) break
        for(const child of batch) await collect(child,path+'/'+child.name)
      }
    }
  }
  for (const entry of entries) await collect(entry)
  return result
}
