export type Input = {file:string;source:string}
export const yamlFile = (name:string)=>/\.ya?ml$/i.test(name)
export async function dropped(transfer:DataTransfer) {
  const files = [...transfer.files]
  const entries = [...transfer.items].map(i=>i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry=>!!e)
  if (!entries.some(e=>e.isDirectory)) return files
  const result:File[] = []
  let count = 0
  async function collect(entry:FileSystemEntry) {
    if (++count>5000) throw Error('Directory too large')
    if (entry.isFile && yamlFile(entry.name)) {
      result.push(await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject)))
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject))
        if (!batch.length) break
        for(const child of batch) await collect(child)
      }
    }
  }
  for (const entry of entries) await collect(entry)
  return result
}
