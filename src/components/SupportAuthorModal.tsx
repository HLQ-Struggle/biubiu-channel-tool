import alipayQrCodeUrl from '../assets/support/alipay.png';
import wechatPayQrCodeUrl from '../assets/support/wechat-pay.png';

interface SupportAuthorModalProps {
  onClose: () => void;
}

const supportMethods = [
  {
    name: '微信支付',
    description: '推荐使用微信扫码，请作者喝杯咖啡。',
    imageUrl: wechatPayQrCodeUrl,
  },
  {
    name: '支付宝',
    description: '也可以使用支付宝扫码支持。',
    imageUrl: alipayQrCodeUrl,
  },
];

/**
 * 展示作者赞赏二维码，给内部使用者一个轻量的支持入口。
 */
export function SupportAuthorModal({ onClose }: SupportAuthorModalProps) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="support-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-author-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="support-modal-header">
          <div>
            <p className="eyebrow">Support Biubiu</p>
            <h2 id="support-author-title">请作者喝杯咖啡</h2>
            <p>如果这个工具帮你节省了时间，可以扫码支持一下作者继续维护。</p>
          </div>
          <button className="support-close-button" type="button" aria-label="关闭感谢作者弹窗" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="support-methods">
          {supportMethods.map((method) => (
            <article className="support-card" key={method.name}>
              <div className="support-qr-frame">
                <img src={method.imageUrl} alt={`${method.name} 收款码`} />
              </div>
              <h3>{method.name}</h3>
              <p>{method.description}</p>
            </article>
          ))}
        </div>

        <div className="modal-actions support-modal-actions">
          <button className="primary-button" type="button" onClick={onClose}>
            谢谢支持
          </button>
        </div>
      </section>
    </div>
  );
}
