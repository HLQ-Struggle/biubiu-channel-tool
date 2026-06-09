import { useEffect, useState } from 'react';

interface ChannelEditorProps {
  channelsText: string;
  channelCount: number;
  stepLabel?: string;
  onChange: (value: string) => void;
}

/**
 * 渠道编辑区域，用户直接复制粘贴渠道列表即可。
 */
export function ChannelEditor({ channelsText, channelCount, stepLabel = '步骤 3', onChange }: ChannelEditorProps) {
  const [draftText, setDraftText] = useState(channelsText);

  useEffect(() => {
    setDraftText(channelsText);
  }, [channelsText]);

  /**
   * 失去焦点后统一清洗渠道文本，并同步给主页面更新渠道数量。
   */
  function commitChannels() {
    const normalizedText = parseChannels(draftText).join('\n');
    setDraftText(normalizedText);
    onChange(normalizedText);
  }

  return (
    <section className="panel channel-panel">
      <div className="panel-header">
        <div>
          <p className="step-label">{stepLabel}</p>
          <h2>配置渠道</h2>
        </div>
        <span className="pill">已识别 {channelCount} 个</span>
      </div>

      <textarea
        className="channel-input"
        placeholder="请输入渠道名，每行一个，例如：&#10;yingyongbao&#10;huawei&#10;xiaomi"
        value={draftText}
        onBlur={commitChannels}
        onChange={(event) => setDraftText(event.target.value)}
      />
    </section>
  );
}

/**
 * 解析渠道文本，去掉空行并去重。
 */
function parseChannels(value: string) {
  return Array.from(
    new Set(
      value
        .split(/\r?\n/)
        .map((channel) => channel.trim())
        .filter(Boolean),
    ),
  );
}
