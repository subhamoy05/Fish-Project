import styles from './RecoveryForm.module.css'

export function RecoveryIllustration({ kind }: { kind: 'clock' | 'sent' | 'success' }) {
  return <svg className={styles.illustration} viewBox="0 0 190 160" aria-hidden="true">
    <circle cx="94" cy="79" r="66" fill="#DDF2E9" />
    <g className={styles.sparkleA} fill="#EAA042">
      <path d="M22 45 Q24 54 33 56 Q24 58 22 67 Q20 58 11 56 Q20 54 22 45Z" />
    </g>
    <g className={styles.sparkleB} fill="#EAA042">
      <path d="M155 12 Q157 19 164 21 Q157 23 155 30 Q153 23 146 21 Q153 19 155 12Z" />
    </g>
    <g className={styles.envelope}>
      <g transform="rotate(-9 90 83)" stroke="#073C41" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M34 75 L86 32 Q90 29 94 33 L142 74 L140 129 L35 129Z" fill="#028975" />
        <path d="M48 53 Q48 48 54 48 L119 48 Q124 48 124 54 L124 112 L48 112Z" fill="#fffef5" />
        <path d="M61 66 H106 M61 77 H96" stroke="#80bdb0" strokeWidth="4" />
        <path d="M34 75 L88 105 L142 74 L140 129 L35 129Z" fill="#23B699" />
        <path d="M35 129 L78 94 Q88 87 98 95 L140 129Z" fill="#55CFB2" />
      </g>
    </g>
    {kind === 'clock' && <g stroke="#073C41" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="137" cy="111" r="27" fill="#FFCE73" />
      <g className={styles.clockHand}><path d="M137 96 V111 L149 116" fill="none" /></g>
    </g>}
    {kind !== 'clock' && <g className={styles.checkBadge}>
      <circle cx="137" cy="111" r="27" fill="#028975" stroke="#073C41" strokeWidth="3" />
      <path className={styles.checkStroke} d="M124 111 L134 121 L151 101" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
    </g>}
  </svg>
}

const wavePaths = [
  'M0 38 C180 -57 315 103 550 45 S840 -10 1000 38',
  'M0 40 C180 130 340 -10 530 42 S845 -38 1000 40',
  'M0 69 C165 3 330 122 550 75 S820 135 1000 69',
]

export function RecoveryWaves() {
  return <div className={styles.waves} aria-hidden="true">
    {wavePaths.map((path, index) => <svg key={path} className={styles.wave} viewBox="0 0 2000 100" preserveAspectRatio="none">
      {[0, 1000].map(x => <g key={x} transform={`translate(${x} 0)`}>
        <path d={`${path} L1000 100 H0 Z`} fill={['#BCE6DA', '#55BCAD', '#00796F'][index]} />
        <path d={path} fill="none" stroke="white" strokeOpacity=".5" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
      </g>)}
    </svg>)}
  </div>
}
