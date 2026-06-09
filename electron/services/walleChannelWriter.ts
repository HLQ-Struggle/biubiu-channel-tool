import fs from 'node:fs/promises';
import type { ChannelWriter, WriteChannelOptions } from './channelWriter.js';

const EOCD_SIGNATURE = 0x06054b50;
const APK_SIG_BLOCK_MAGIC = Buffer.from('APK Sig Block 42', 'ascii');
const WALLE_CHANNEL_BLOCK_ID = 0x71777777;
const UINT32_MAX = 0xffffffff;

interface ApkSigningBlock {
  startOffset: number;
  centralDirectoryOffset: number;
  eocdOffset: number;
  pairs: SigningBlockPair[];
}

interface SigningBlockPair {
  id: number;
  value: Buffer;
}

export class WalleChannelWriter implements ChannelWriter {
  /**
   * 复制源 APK 的结构，并在 APK Signing Block 中写入 Walle 渠道信息。
   */
  async write(options: WriteChannelOptions) {
    const sourceBuffer = await fs.readFile(options.sourceApkPath);
    const signingBlock = findApkSigningBlock(sourceBuffer);
    const nextPairs = signingBlock.pairs.filter((pair) => pair.id !== WALLE_CHANNEL_BLOCK_ID);

    nextPairs.push({
      id: WALLE_CHANNEL_BLOCK_ID,
      value: createWallePayload(options.channel),
    });

    const nextSigningBlock = buildApkSigningBlock(nextPairs);
    const outputBuffer = replaceSigningBlock(sourceBuffer, signingBlock, nextSigningBlock);

    await fs.writeFile(options.outputApkPath, outputBuffer);

    const writtenChannel = await readWalleChannel(options.outputApkPath);
    if (writtenChannel !== options.channel) {
      throw new Error(`渠道写入校验失败，期望 ${options.channel}，实际 ${writtenChannel ?? '未读取到渠道'}`);
    }
  }
}

/**
 * 读取 APK 中的 Walle 渠道值，用于写入后的自校验。
 */
export async function readWalleChannel(apkPath: string) {
  const apk = await fs.readFile(apkPath);
  const signingBlock = findApkSigningBlock(apk);
  const channelPair = signingBlock.pairs.find((pair) => pair.id === WALLE_CHANNEL_BLOCK_ID);

  if (!channelPair) {
    return null;
  }

  return parseWallePayload(channelPair.value);
}

function parseWallePayload(value: Buffer) {
  const text = value.toString('utf8').trim();
  if (!text) {
    return null;
  }

  try {
    const payload = JSON.parse(text) as { channel?: unknown };
    if (typeof payload.channel === 'string' && payload.channel.trim()) {
      return payload.channel;
    }
  } catch {
    return text;
  }

  return null;
}

/**
 * 生成 Walle 读取器兼容的 JSON payload。
 */
function createWallePayload(channel: string) {
  const payload = {
    channel,
  };

  return Buffer.from(JSON.stringify(payload), 'utf8');
}

/**
 * 从 APK 的 ZIP 中央目录前定位并解析 APK Signing Block。
 */
function findApkSigningBlock(apk: Buffer): ApkSigningBlock {
  const eocdOffset = findEocdOffset(apk);
  const centralDirectoryOffset = apk.readUInt32LE(eocdOffset + 16);

  if (centralDirectoryOffset === UINT32_MAX) {
    throw new Error('暂不支持 ZIP64 APK');
  }

  if (centralDirectoryOffset < 32 || centralDirectoryOffset > apk.length) {
    throw new Error('APK 中央目录偏移异常');
  }

  const magicOffset = centralDirectoryOffset - APK_SIG_BLOCK_MAGIC.length;
  const magic = apk.subarray(magicOffset, centralDirectoryOffset);
  if (!magic.equals(APK_SIG_BLOCK_MAGIC)) {
    throw new Error('未找到 APK Signing Block，当前 APK 可能不支持 Walle 写渠道');
  }

  const blockSize = Number(apk.readBigUInt64LE(centralDirectoryOffset - 24));
  const blockTotalSize = blockSize + 8;
  const startOffset = centralDirectoryOffset - blockTotalSize;

  if (startOffset < 0 || startOffset + 8 >= centralDirectoryOffset) {
    throw new Error('APK Signing Block 大小异常');
  }

  const headerSize = Number(apk.readBigUInt64LE(startOffset));
  if (headerSize !== blockSize) {
    throw new Error('APK Signing Block 头尾大小不一致');
  }

  return {
    startOffset,
    centralDirectoryOffset,
    eocdOffset,
    pairs: parseSigningBlockPairs(apk, startOffset + 8, centralDirectoryOffset - 24),
  };
}

/**
 * 解析 Signing Block 中的所有 ID-value 条目。
 */
function parseSigningBlockPairs(apk: Buffer, pairOffset: number, pairEndOffset: number): SigningBlockPair[] {
  const pairs: SigningBlockPair[] = [];
  let offset = pairOffset;

  while (offset < pairEndOffset) {
    if (offset + 12 > pairEndOffset) {
      throw new Error('APK Signing Block 条目不完整');
    }

    const length = Number(apk.readBigUInt64LE(offset));
    const valueLength = length - 4;
    const idOffset = offset + 8;
    const valueOffset = idOffset + 4;
    const nextOffset = valueOffset + valueLength;

    if (length < 4 || nextOffset > pairEndOffset) {
      throw new Error('APK Signing Block 条目大小异常');
    }

    pairs.push({
      id: apk.readUInt32LE(idOffset),
      value: Buffer.from(apk.subarray(valueOffset, nextOffset)),
    });

    offset = nextOffset;
  }

  return pairs;
}

/**
 * 根据条目列表重建完整的 APK Signing Block 二进制结构。
 */
function buildApkSigningBlock(pairs: SigningBlockPair[]) {
  const pairBuffers = pairs.map((pair) => {
    const buffer = Buffer.alloc(8 + 4 + pair.value.length);
    buffer.writeBigUInt64LE(BigInt(4 + pair.value.length), 0);
    buffer.writeUInt32LE(pair.id, 8);
    pair.value.copy(buffer, 12);

    return buffer;
  });

  const pairsBuffer = Buffer.concat(pairBuffers);
  const blockSize = BigInt(pairsBuffer.length + 24);
  const output = Buffer.alloc(8 + pairsBuffer.length + 8 + APK_SIG_BLOCK_MAGIC.length);

  output.writeBigUInt64LE(blockSize, 0);
  pairsBuffer.copy(output, 8);
  output.writeBigUInt64LE(blockSize, 8 + pairsBuffer.length);
  APK_SIG_BLOCK_MAGIC.copy(output, 16 + pairsBuffer.length);

  return output;
}

/**
 * 用新的 Signing Block 替换旧块，并修正 EOCD 中的中央目录偏移。
 */
function replaceSigningBlock(apk: Buffer, signingBlock: ApkSigningBlock, nextSigningBlock: Buffer) {
  const beforeSigningBlock = apk.subarray(0, signingBlock.startOffset);
  const centralDirectoryAndEocd = Buffer.from(apk.subarray(signingBlock.centralDirectoryOffset));
  const nextCentralDirectoryOffset = beforeSigningBlock.length + nextSigningBlock.length;
  const relativeEocdOffset = signingBlock.eocdOffset - signingBlock.centralDirectoryOffset;

  if (nextCentralDirectoryOffset > UINT32_MAX) {
    throw new Error('输出 APK 太大，暂不支持 ZIP64 APK');
  }

  centralDirectoryAndEocd.writeUInt32LE(nextCentralDirectoryOffset, relativeEocdOffset + 16);

  return Buffer.concat([beforeSigningBlock, nextSigningBlock, centralDirectoryAndEocd]);
}

/**
 * 从 ZIP 尾部向前扫描 EOCD，兼容最多 64KB 的 ZIP comment。
 */
function findEocdOffset(apk: Buffer) {
  const maxCommentLength = 0xffff;
  const minEocdLength = 22;
  const searchStart = Math.max(0, apk.length - minEocdLength - maxCommentLength);

  for (let offset = apk.length - minEocdLength; offset >= searchStart; offset -= 1) {
    if (apk.readUInt32LE(offset) === EOCD_SIGNATURE) {
      return offset;
    }
  }

  throw new Error('未找到 ZIP End of Central Directory，APK 文件可能已损坏');
}
