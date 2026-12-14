/** A small vector landscape for the listening player. */
export function Portal() {
  return <svg className="solo-art" viewBox="0 0 200 190" aria-hidden="true">
    <defs>
      <radialGradient id="mist">
        <stop stopColor="#ecfffe"/><stop offset=".29" stopColor="#57dbff"/>
        <stop offset=".6" stopColor="#5962ff" stopOpacity=".76"/><stop offset="1" stopColor="#7634ff" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="light" x2="0" y2="1">
        <stop stopColor="#5127bb"/><stop offset=".54" stopColor="#1c9bfe"/><stop offset="1" stopColor="#c4ffff"/>
      </linearGradient>
    </defs>
    <ellipse cx="110" cy="98" rx="112" ry="109" fill="url(#mist)"/>
    <g fill="#afffff">
      {Array.from({length:34}, (_,i) => <circle key={i} cx={25+(i*83)%170} cy={11+(i*i*17)%114} r={i%4===0?1.2:.6}/>)}
      <path d="M59 42l1-7 1 7 5 1-5 1-1 6-1-6-5-1zM155 26l1-5 1 5 4 1-4 1-1 5-1-5-4-1z"/>
    </g>
    <path fill="#302569" d="M20 150l30-63 8 11 6-25 10 42 15 17 44-8 23-54 5 10 9-24 9 44 21-29v110H20z"/>
    <path fill="#101539" d="M69 134V78l-4-5 6-2V60l39-34 39 34v11l6 2-4 5v56z"/>
    <path fill="url(#light)" stroke="#c6ffff" strokeWidth="2" d="M83 132V69q1-9 27-29 26 20 27 29v63z"/>
    <path d="M74 116V65l36-32 36 32v51M87 132V74q0-9 23-28 23 19 23 28v58" stroke="#63dfff" fill="none"/>
    <path d="M110 57l6 17-6 17-6-17z" fill="#aeffff"/>
    <path d="M110 63l3 11-3 10-3-10z" fill="#5446ca"/>
    <path fill="#fafcff" d="M95 103l5-14-2 12 4-1-11 23 6-20zM127 81l-4 16 4-1-8 22 4-18-4 2z"/>
    <path fill="#263275" d="M81 126h58l61 64H15z"/>
    {Array.from({length:10},(_,i)=><path key={i} fill="#8dfcff" opacity={1-i*.085} d={`M${80-i*5} ${126+i*3+i*i*.45}h${60+i*10}l2 2H${78-i*5}z`}/>)}
    <path fill="#161638" d="M0 190l64-49-27 3 11-60 11 40 4-16 9 24 12 3-48 55zm200 0h-12l-54-54 18-3 11-42 11 36 26-39z"/>
    <path fill="#090f2d" d="M0 190l39-39 11 5 9-13 12 6-26 41zm200 0h-31l-18-23 15-19 9 8 17-46 8 37z"/>
    <path fill="#5ce4ff" d="M49 89l5 34 5 1zm114 4-5 39-6 1zm-8 64 11-9-16 21zm-96-14 12 6-6 2z"/>
  </svg>;
}
