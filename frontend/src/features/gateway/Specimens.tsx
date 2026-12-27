// Illustrative print compositions. Kept separate from the functional sample desk.
export function Slides() {
  return <div className="vx-print vx-slides" aria-hidden="true">
    <div className="vx-leaf layer-back">
      <b>02</b><span>Changing seasons</span>
      <svg viewBox="0 0 150 60" fill="none" stroke="currentColor">
        <path d="M0 42C40 42 31 6 67 6S120 58 150 55M0 58C52 58 53 18 98 18S120 30 150 29"/>
      </svg>
    </div>
    <div className="vx-leaf layer-main">
      <small>FIELD NOTES&emsp; /&emsp; JAPAN</small>
      <strong>After<br/><i>the rain</i></strong>
      <svg viewBox="0 0 360 205" preserveAspectRatio="none">
        <circle cx="265" cy="80" r="55" fill="#c6543e"/>
        <path fill="#ada994" d="M0 160L62 137L93 151L111 149L140 153L203 121L217 126L272 98L296 110L317 100L360 112V205H0Z"/>
        <path fill="#667d79" d="M0 165L44 158L83 171L129 166L161 152L204 148L254 124L279 126L333 100L360 95V205H0Z"/>
        <path fill="#314950" d="M0 169L29 163L106 176L154 172L216 158L254 156L319 137L360 116V205H0Z"/>
        <path fill="#1f303b" d="M0 178L71 174L135 190L212 172L276 167L360 151V205H0Z"/>
        <path d="M198 51q6 -1 11 3q2 -7 9 -9m-34 19q5 0 8 3q2 -5 7 -6" stroke="#293641" strokeWidth="1.6" fill="none"/>
      </svg>
    </div>
    <div className="vx-leaf layer-front">
      <b>Rainfall</b><span>Spring&emsp; /&emsp; mm</span>
      <div>{[33,58,41,75,94,63,32].map((v,i)=><i key={i} style={{height:v+'%'}}/>)}</div>
    </div>
  </div>
}

export function Papers() {
  return <div className="vx-print vx-papers" aria-hidden="true">
    <div className="vx-leaf layer-back"><b>ROAST</b><small>COFFEE BAR</small>
      <hr/>Batch brew&emsp; 4<br/>Latte&emsp;&emsp;&emsp; 6<br/>Croissant&emsp; 5<hr/>TOTAL&emsp; 15.00
      <div/>
    </div>
    <div className="vx-leaf layer-main">
      <b><i/> Northline</b><hr/>
      <strong>Invoice</strong><span>#1042</span>
      <p>Editorial design <b>$1,200.00</b></p><p>Printing <b>$ 240.00</b></p>
      <hr/><p>Total <mark>$1,440.00</mark></p>
      <small>Northline Studio&emsp; /&emsp; Tokyo</small>
    </div>
    <div className="vx-leaf layer-front">
      <b>Extracted fields</b>
      <p>Vendor <span>Northline</span></p><p>Invoice <span>#1042</span></p>
      <p>Amount <span>$1,440.00</span></p>
    </div>
  </div>
}

export function Structure(){
  return <svg className="vx-structure" aria-hidden="true" viewBox="0 0 900 560" preserveAspectRatio="none">
    <g stroke="#343939" fill="none" strokeWidth="1.25">
      <circle cx="720" cy="380" r="290"/><path d="M72 560H900M728 0V655M291 560L730 123"/>
      <path d="M312 0V530M125 376H900" opacity=".35"/>
      <path d="M300 104h24m-12 -12v24M716 688h24m-12 -12v24"/>
    </g>
    <circle cx="627" cy="294" r="145" fill="#bc4a35"/>
    <path d="M96 560L345 284V560Z" fill="#d49638"/>
    <path d="M656 560H900V461H755V408H656Z" fill="#294b65"/>
    <path d="M767 419v-92h92a92 92 0 0 1-92 92" fill="#242831"/>
    <g stroke="#242831" strokeWidth="3">{Array.from({length:9},(_,i)=><path key={i} d={'M'+(219+i*8)+' 560v-104'}/>)}</g>
  </svg>
}
