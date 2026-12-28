import s from './UnreadNote.module.css';

// Says that amounts or a history are the last known ones (helper/unreadNotes).
const UnreadNote = ({text}) =>
  text ? (
    <div className={s.container} role='status'>
      <p className={s.text}>{text}</p>
    </div>
  ) : null;

export default UnreadNote;
