import styles from "./Account.module.css";

const initialsOf = (firstName, lastName) =>
  [firstName, lastName]
    // Array.from splits by character, so a name starting with an emoji or a
    // rare letter isn't cut in half.
    .map((name) => Array.from(name?.trim() ?? "")[0] ?? "")
    // Zero-width non-joiner: Arabic initials would otherwise connect and read
    // as a word.
    .join("\u200c")
    .toUpperCase();

/** A person's initials in a circle. The name is always written next to it. */
export function Avatar({ firstName, lastName, size, fontSize }) {
  return (
    <span
      aria-hidden="true"
      className={styles.avatar}
      style={{ width: size, height: size, fontSize }}
    >
      {initialsOf(firstName, lastName)}
    </span>
  );
}
