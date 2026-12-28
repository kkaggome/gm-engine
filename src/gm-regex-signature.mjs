// 同一套序列化用于构建时的旧版指纹与安装时的检查。ID 在导入时可能被重新分配。
export function gmRxSignature(r) {
  return JSON.stringify([r.scriptName, r.findRegex, r.replaceString, r.trimStrings || [],
    r.placement, !!r.markdownOnly, !!r.promptOnly, !!r.runOnEdit, r.substituteRegex ?? 0,
    r.minDepth ?? null, r.maxDepth ?? null, !!r.disabled]);
}
