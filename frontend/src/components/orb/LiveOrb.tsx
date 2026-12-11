import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GlassOrb } from '@/components/mm/Orb'

/**
 * MetaMate's large "living" orb (lobby): WebGL liquid glass with eyes that follow the cursor and blink.
 * Ported from the prototype's LiveOrb (shader verbatim; moods/pops left out). One WebGL context, mounted
 * only on the lobby, never inside the live call. `speaking` is read through a ref, so changing it never
 * recreates the GL context. Falls back to the sprite orb without WebGL; static under reduced motion.
 */
const ORB_FS = `precision highp float;uniform vec2 r;uniform float t;uniform vec2 m;uniform float sp;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.55;for(int i=0;i<3;i++){v+=a*n(p);p=p*1.9+vec2(1.7,9.2);a*=.45;}return v/.9;}
void main(){vec2 uv=(gl_FragCoord.xy*2.-r)/min(r.x,r.y);float R=.8;float d=length(uv);
 if(d>R){float g=exp(-(d-R)*9.)*.26*smoothstep(1.,.85,max(abs(uv.x),abs(uv.y)));gl_FragColor=vec4(vec3(1.,.45,.25)*g,g);return;}
 vec2 p=uv/R;vec3 N=vec3(p,sqrt(max(0.,1.-dot(p,p))));
 float tt=t*.16*(1.+1.3*sp);
 vec2 q=N.xy/(N.z+.8)*.95+m*.32;
 vec2 w=vec2(fbm(q*1.1+vec2(tt,-tt*.6)),fbm(q*1.1+vec2(5.2-tt*.4,1.3+tt)));
 vec2 qq=q+(w-.5)*1.5;
 float g=.5+.5*sin(qq.x*2.1+qq.y*1.5+w.x*3.2-tt*1.3);
 float f=mix(g,fbm(qq*1.2+tt*.3),.4);
 vec3 cd=vec3(.42,.03,.03),cr=vec3(.95,.12,.05),co=vec3(1.,.40,.10),cp=vec3(1.,.70,.52),cc=vec3(.30,.82,1.),ck=vec3(1.,.38,.55);
 vec3 col=mix(cd,cr,smoothstep(.05,.36,f));col=mix(col,co,smoothstep(.34,.58,f));col=mix(col,cp,smoothstep(.6,.82,f));
 col=mix(col,ck,smoothstep(.62,.8,w.x)*smoothstep(.25,.5,f)*.55);
 col=mix(col,cc,smoothstep(.66,.8,w.y)*.85);
 float vein=1.-smoothstep(0.,.02,abs(fract(f*6.+w.x*2.5)-.5)-.455);col=mix(col,min(vec3(1.),col*1.25+.08),vein*.2);
 float mott=fbm(q*6.+w*3.);col*=.93+.12*mott;
 vec3 L=normalize(vec3(-.45+m.x*.35,.55+m.y*.35,.75));float df=clamp(dot(N,L),0.,1.);
 col*=.72+.38*df;col*=.86+.14*N.y;
 vec3 Rf=reflect(-L,N);float s1=pow(clamp(Rf.z,0.,1.),70.),s2=pow(clamp(Rf.z,0.,1.),7.);col+=s1*.95+s2*.12;
 float fr=pow(1.-N.z,3.);col=mix(col,vec3(1.,.88,.86),fr*.5);
 vec3 ir=.5+.5*cos(6.283*(fr*1.3+N.y*.3+vec3(0.,.33,.67))+tt*2.);col+=ir*fr*.22;
 float gr=h(floor(gl_FragCoord.xy*.7)+floor(t*14.)*7.13)-.5;col+=gr*.075;
 float spk=step(.9975,h(floor(gl_FragCoord.xy/2.2)+floor(t*2.)*3.7));col+=spk*.55*(.4+df);
 col+=smoothstep(R-.035,R-.004,d)*.25;
 float a=smoothstep(R,R-.008,d);gl_FragColor=vec4(col*a,a);}`

const ORB_VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

export default function LiveOrb({ size = 440, speaking = false }: { size?: number; speaking?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const eyesRef = useRef<HTMLDivElement>(null)
  const speakingRef = useRef(speaking)
  const [webgl, setWebgl] = useState(true)
  const [blink, setBlink] = useState(false)
  const [near, setNear] = useState(false)

  useEffect(() => {
    speakingRef.current = speaking
  }, [speaking])

  useEffect(() => {
    const canvas = canvasRef.current
    const gl = canvas?.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true })
    if (!canvas || !gl) {
      setWebgl(false)
      return
    }
    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      return shader
    }
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, ORB_VS))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, ORB_FS))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebgl(false)
      return
    }
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const attr = gl.getAttribLocation(program, 'a')
    gl.enableVertexAttribArray(attr)
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0)
    const U = {
      r: gl.getUniformLocation(program, 'r'),
      t: gl.getUniformLocation(program, 't'),
      m: gl.getUniformLocation(program, 'm'),
      sp: gl.getUniformLocation(program, 'sp'),
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let tx = 0
    let ty = 0
    let cx = 0
    let cy = 0
    let spk = 0
    let raf = 0
    let alive = true
    const t0 = performance.now()
    const onMove = (event: PointerEvent) => {
      const wrap = wrapRef.current
      if (!wrap) return
      const rect = wrap.getBoundingClientRect()
      const ox = rect.left + rect.width / 2
      const oy = rect.top + rect.height / 2
      let dx = (event.clientX - ox) / (rect.width * 0.9)
      let dy = (event.clientY - oy) / (rect.height * 0.9)
      const len = Math.hypot(dx, dy)
      if (len > 1) {
        dx /= len
        dy /= len
      }
      tx = dx
      ty = dy
      setNear(Math.hypot(event.clientX - ox, event.clientY - oy) < rect.width * 0.6)
    }
    const onLeave = () => {
      tx = 0
      ty = 0
      setNear(false)
    }
    window.addEventListener('pointermove', onMove)
    document.addEventListener('mouseleave', onLeave)
    const frame = (now: number) => {
      if (!alive) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = Math.round(canvas.clientWidth * dpr)
      const H = Math.round(canvas.clientHeight * dpr)
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W
        canvas.height = H
        gl.viewport(0, 0, W, H)
      }
      cx += (tx - cx) * 0.08
      cy += (ty - cy) * 0.08
      spk += ((speakingRef.current ? 1 : 0) - spk) * 0.05
      gl.uniform2f(U.r, W, H)
      gl.uniform1f(U.t, reduce ? 2 : (now - t0) / 1000)
      gl.uniform2f(U.m, cx, -cy)
      gl.uniform1f(U.sp, spk)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      const eyes = eyesRef.current
      if (eyes) {
        const k = size * 0.11
        eyes.style.transform = `translate(${cx * k}px,${cy * k}px) scale(${1 - Math.abs(cx) * 0.12},1)`
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [size])

  // Blink every few seconds (not under reduced motion).
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0
    const schedule = () => {
      timer = window.setTimeout(() => {
        setBlink(true)
        window.setTimeout(() => setBlink(false), 140)
        schedule()
      }, 2600 + Math.random() * 3200)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])

  if (!webgl) return <GlassOrb size={size * 0.8} speaking={speaking} label="MetaMate" />
  const D = size * 0.8
  return (
    <div
      ref={wrapRef}
      className={'liveorb f-open' + (near ? ' near' : '') + (speaking ? ' talk' : '')}
      style={{ width: size, height: size }}
      role="img"
      aria-label="MetaMate, your AI demo guide"
    >
      <span className="lo-ring r1" />
      <span className="lo-ring r2" />
      <span className="lo-ring r3" />
      <canvas ref={canvasRef} className="lo-cv" />
      <div className="lo-face">
        <div
          ref={eyesRef}
          className={'lo-eyes m-open' + (blink ? ' blink' : '')}
          style={{ gap: D * 0.11, '--sw': `${Math.max(5, Math.round(D * 0.05))}px`, '--D': `${D}px` } as CSSProperties}
        >
          <i className="eL" style={{ width: D * 0.2, height: D * 0.24 }} />
          <i className="eR" style={{ width: D * 0.2, height: D * 0.24 }} />
          <span className="lo-blush bl" />
          <span className="lo-blush br" />
          <b className="lo-mouth" />
        </div>
      </div>
    </div>
  )
}
