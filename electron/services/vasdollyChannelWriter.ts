import fs from 'node:fs/promises';
import type { ChannelWriter, WriteChannelOptions } from './channelWriter.js';

const EOCD_SIGNATURE = 0x06054b50;
const APK_SIG_BLOCK_MAGIC = Buffer.from('APK Sig Block 42', 'ascii');
const VASDOLLY_CHANNEL_BLOCK_ID = 0x881155ff;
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

interface VasDollyBatchJob {
  channel: string;
  outputApkPath: string;
  onProgress?: (progress: number, stage: string) => void;
}

interface VasDollyBatchOptions {
  sourceApkPath: string;
  jobs: VasDollyBatchJob[];
}

/**
 * VasDolly 快速模式：向 APK Signing Block 写入渠道，不解包、不重签名。
 */
export class VasDollyChannelWriter implements ChannelWriter {
  async write(options: WriteChannelOptions) {
    await this.writeBatch({
      sourceApkPath: options.sourceApkPath,
      jobs: [
        {
          channel: options.channel,
          outputApkPath: options.outputApkPath,
          onProgress: options.onProgress,
        },
      ],
    });
  }

  /**
   * 批量生成渠道包时只读取一次源 APK，逐个替换 VasDolly 渠道块并输出。
   */
  async writeBatch(options: VasDollyBatchOptions) {
    const sourceBuffer = await fs.readFile(options.sourceApkPath);
    const signingBlock = findApkSigningBlock(sourceBuffer);

    for (const [index, job] of options.jobs.entries()) {
      const label = `${index + 1}/${options.jobs.length} ${job.channel}`;
      job.onProgress?.(20, `读取签名块：${label}`);

      const outputBuffer = writeChannelToBuffer(sourceBuffer, signingBlock, job.channel);
      job.onProgress?.(70, `写入 VasDolly 渠道：${label}`);
      await fs.writeFile(job.outputApkPath, outputBuffer);

      const writtenChannel = readVasDollyChannelFromBuffer(outputBuffer);
      if (writtenChannel !== job.channel) {
        throw new Error(`VasDolly 渠道校验失败，期望 ${job.channel}，实际 ${writtenChannel ?? '未读取到渠道'}`);
      }

      job.onProgress?.(100, `生成完成：${label}`);
    }
  }
}

export async function readVasDollyChannel(apkPath: string) {
  const apk = await fs.readFile(apkPath);
  return readVasDollyChannelFromBuffer(apk);
}

/**
 * 在内存中写入 VasDolly 渠道块。
 */
function writeChannelToBuffer(sourceBuffer: Buffer, signingBlock: ApkSigningBlock, channel: string) {
  const nextPairs = signingBlock.pairs.filter((pair) => pair.id !== VASDOLLY_CHANNEL_BLOCK_ID);
  nextPairs.push({
    id: VASDOLLY_CHANNEL_BLOCK_ID,
    value: Buffer.from(channel, 'utf8'),
  });

  const nextSigningBlock = buildApkSigningBlock(nextPairs);
  return replaceSigningBlock(sourceBuffer, signingBlock, nextSigningBlock);
}

/**
 * 从 APK buffer 中读取 VasDolly 渠道，用于写入后的自校验。
 */
function readVasDollyChannelFromBuffer(apk: Buffer) {
  const signingBlock = findApkSigningBlock(apk);
  const channelPair = signingBlock.pairs.find((pair) => pair.id === VASDOLLY_CHANNEL_BLOCK_ID);
  return channelPair ? channelPair.value.toString('utf8') : null;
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

  const magicOffset = centralDirectoryOffset - APK_SIG_BLOCK_MAGIC.length;
  const magic = apk.subarray(magicOffset, centralDirectoryOffset);
  if (!magic.equals(APK_SIG_BLOCK_MAGIC)) {
    throw new Error('未找到 APK Signing Block，当前 APK 不适合 VasDolly 快速模式，请改用 apktool 兼容模式');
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
 * 解析 Signing Block 中的 ID-value 条目。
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
 * 重建 APK Signing Block。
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
 * 替换 Signing Block，并修正 EOCD 中的中央目录偏移。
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
 * 从 ZIP 尾部向前扫描 EOCD。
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
