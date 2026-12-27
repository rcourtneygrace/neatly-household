import { Icon } from './Icon';
import './deep-tag.css';

/** The "Deep clean" tag: checklist icon and words in accent blue on the tint (Today, Plan, the pop-up). */
export function DeepCleanTag() {
  return (
    <span className="deep-tag">
      <Icon name="checklist" size={12} />
      Deep clean
    </span>
  );
}
