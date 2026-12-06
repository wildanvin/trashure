import Image from "next/image";
import styles from "./marketplace.module.css";

const agents = {
  selly: {
    name: "Selly",
    title: "What do you want to sell?",
    intro: "Show me what you’re selling. I’ll help you write the listing.",
  },
  getty: {
    name: "Getty",
    title: "What do you want to get?",
    intro: "Tell me what you want to make. I’ll look for pieces that work together.",
  },
};

export function AgentIntro({ agent }: { agent: keyof typeof agents }) {
  const { name, title, intro } = agents[agent];
  return (
    <div className={styles.agentIntro} data-agent={agent}>
      <div className={styles.agentCopy}>
        <p className={styles.agentName} translate="no">
          {name}
        </p>
        <h1>{title}</h1>
        <p className={styles.agentDescription}>{intro}</p>
      </div>
      <Image
        className={styles.agentPortrait}
        src={`/studio/${agent}.webp`}
        alt=""
        width={144}
        height={144}
        priority
        unoptimized
      />
    </div>
  );
}
