import type { CSSProperties } from 'react'

/**
 * Small MetaMate orb and people avatars, ported from the prototype (`Orb`, `getOrbSprite`).
 * The glass orb is rendered ONCE with WebGL into a 96-frame sprite strip, then animated with CSS
 * `steps()`, so any number of small orbs cost no GPU work. Falls back to the CSS gradient orb
 * when WebGL is unavailable. Animation stops under prefers-reduced-motion (prototype CSS).
 */
const GORB_N = 96
const GORB_S = 144
let sprite: string | null = null

const FRAGMENT = `precision highp float;uniform float t;uniform vec2 res;
 mat3 rot(vec3 ax,float a){ax=normalize(ax);float s=sin(a),c=cos(a),oc=1.-c;return mat3(oc*ax.x*ax.x+c,oc*ax.x*ax.y-ax.z*s,oc*ax.z*ax.x+ax.y*s,oc*ax.x*ax.y+ax.z*s,oc*ax.y*ax.y+c,oc*ax.y*ax.z-ax.x*s,oc*ax.z*ax.x-ax.y*s,oc*ax.y*ax.z+ax.x*s,oc*ax.z*ax.z+c);}
 void main(){vec2 p=(gl_FragCoord.xy/res)*2.-1.;p*=1.03;float r=length(p);if(r>1.){gl_FragColor=vec4(0.);return;}
  float z=sqrt(max(0.,1.-r*r));
  vec3 deep=vec3(.075,.01,.003),mid=vec3(.6,.075,.008),rimc=vec3(1.,.24,.03);
  vec3 col=mix(deep,mid,smoothstep(.5,1.,r));col=mix(col,rimc,pow(r,5.)*.95);
  col+=vec3(1.,.28,.06)*smoothstep(.75,.0,length(p-vec2(.4,-.42)))*.4;
  mat3 R=rot(vec3(.25,1.,.15),t);mat3 R2=rot(vec3(1.,.2,-.3),-t);
  vec3 acc=vec3(0.);
  for(int i=0;i<7;i++){float k=(float(i)+.5)/7.;vec3 q=vec3(p,mix(z,-z,k));vec3 a=R*q;vec3 b=R2*q;float w=1.-.55*k;
   float s1=a.y+.32*sin(2.3*a.x+t)+.18*cos(3.*a.z-2.*t);float s2=dot(b,normalize(vec3(.7,-.4,.55)))+.28*sin(2.6*b.y+2.*t)+.15*sin(3.4*b.x-t);float s3=a.x*.8+a.z*.6+.25*cos(2.1*a.y-t);
   acc+=vec3(1.,.6,.36)*exp(-pow(s1/.11,2.))*w*.22+vec3(1.,.36,.1)*exp(-pow(s2/.16,2.))*w*.2+vec3(.92,.18,.03)*exp(-pow(s3/.22,2.))*w*.14;}
  col+=acc*(.45+.55*z);
  float f=pow(1.-z,2.2);float ang=atan(p.y,p.x);
  vec3 ir=mix(vec3(1.,.4,.16),vec3(1.,.88,.72),.5+.5*sin(ang*2.+t));ir=mix(ir,vec3(1.,.55,.4),.5+.5*sin(ang*3.-2.*t));
  col+=ir*pow(1.-z,3.)*1.05;
  col+=vec3(1.,.95,.9)*smoothstep(.3,.0,length((p-vec2(-.34,.5))*vec2(1.,1.7)))*.42;
  float arc=abs(length(p-vec2(.05,-.05))-.78);col+=vec3(1.,.86,.72)*smoothstep(.03,.0,arc)*smoothstep(.2,.9,-p.x+p.y*.2+.4)*.14;
  col+=vec3(1.,.78,.6)*smoothstep(.95,.995,r)*.35;
  col=min(col,vec3(1.));
  gl_FragColor=vec4(col,smoothstep(1.,.982,r));}`

function getOrbSprite(): string {
  if (sprite !== null) return sprite
  sprite = ''
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = GORB_S
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true })
    if (!gl) return ''
    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('shader')
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'compile')
      return shader
    }
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const attr = gl.getAttribLocation(program, 'a')
    gl.enableVertexAttribArray(attr)
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0)
    const time = gl.getUniformLocation(program, 't')
    gl.uniform2f(gl.getUniformLocation(program, 'res'), GORB_S, GORB_S)
    const strip = document.createElement('canvas')
    strip.width = GORB_S * GORB_N
    strip.height = GORB_S
    const ctx = strip.getContext('2d')
    if (!ctx) return ''
    for (let i = 0; i < GORB_N; i++) {
      gl.viewport(0, 0, GORB_S, GORB_S)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(time, (i / GORB_N) * Math.PI * 2)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      ctx.drawImage(canvas, i * GORB_S, 0)
    }
    sprite = strip.toDataURL('image/png')
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    sprite = ''
  }
  return sprite
}

/** MetaMate's small glass orb. `speaking` should come from real agent audio activity. */
export function GlassOrb({ size = 64, speaking = false, label }: { size?: number; speaking?: boolean; label?: string }) {
  const src = getOrbSprite()
  return (
    <div
      className={'orb ai' + (speaking ? ' speaking' : '') + (src ? ' glass' : '')}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {src && <span className="gorb" style={{ '--s': `${size}px`, backgroundImage: `url(${src})` } as CSSProperties} />}
    </div>
  )
}

const GRADIENTS = ['#4a4a4a,#202020', '#c9bfb2,#8f8274', '#f0b46a,#b25000', '#6fc79a,#1f8a55', '#d8a48a,#9a5a3e', '#b8a99a,#6b6358']

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  )
}

/** People avatar: warm gradient + initials (no orange: orange is reserved for the AI). */
export function Avatar({ name, size = 40, speaking = false, className = '' }: { name: string; size?: number; speaking?: boolean; className?: string }) {
  const hash = [...(name || '?')].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % GRADIENTS.length
  const [from, to] = (GRADIENTS[hash] ?? GRADIENTS[0]!).split(',')
  return (
    <div
      className={'avatar' + (speaking ? ' speaking' : '') + (className ? ` ${className}` : '')}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(145deg,${from},${to})` }}
      aria-hidden="true"
    >
      {initials(name)}
    </div>
  )
}
