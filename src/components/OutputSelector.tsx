import { getBiubiuApi } from '../services/biubiuApi';
import { createOutputApkName } from '../utils/outputNamer';

interface OutputSelectorProps {
  outputDirectory: string;
  outputApkNamePrefix: string;
  stepLabel?: string;
  title?: string;
  onNamePrefixChange: (value: string) => void;
  onSelect: (path: string) => void;
}

/**
 * 输出目录选择区域，通过 preload 暴露的 API 调起系统目录选择器。
 */
export function OutputSelector({
  outputDirectory,
  outputApkNamePrefix,
  stepLabel = '步骤 2',
  title = '输出目录',
  onNamePrefixChange,
  onSelect,
}: OutputSelectorProps) {
  const exampleOutputApkName = createOutputApkName('hebiubiu', outputApkNamePrefix);

  /**
   * 选择并保存渠道包输出目录。
   */
  async function selectDirectory() {
    const selectedPath = await getBiubiuApi().selectOutputDirectory(outputDirectory);
    if (selectedPath) {
      onSelect(selectedPath);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="step-label">{stepLabel}</p>
          <h2>{title}</h2>
        </div>
        <button className="secondary-button" type="button" onClick={() => void selectDirectory()}>
          选择目录
        </button>
      </div>
      <div className="output-path path-scroll" title={outputDirectory}>
        {outputDirectory || '请选择渠道包输出目录'}
      </div>
      <label className="naming-rule-field">
        <span>输出 Apk 前缀名称</span>
        <input
          className="naming-rule-input"
          placeholder="默认 biu_"
          type="text"
          value={outputApkNamePrefix}
          onChange={(event) => onNamePrefixChange(event.target.value)}
        />
      </label>
      <p className="helper-text naming-rule-helper">
        命名规则：前缀 + 当前渠道名称 + .apk；按当前前缀，渠道 hebiubiu 会生成 {exampleOutputApkName}。
      </p>
    </section>
  );
}
