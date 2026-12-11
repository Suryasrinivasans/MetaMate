/* Glass orb sprite renderer.
   Renders a seamless loop of the MetaMate glass sphere into a horizontal sprite sheet once,
   then every <Orb> plays it with a CSS steps() animation (cheap for many orbs on screen).
   Colours are shader constants (vec3 floats), tuned to the accent and ok tokens. */

export type OrbVariant = 'orange' | 'green'

const FRAG = `precision highp float;uniform float t;uniform vec2 res;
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

const GREEN_SWAP: [string, string][] = [['vec3(.075,.01,.003)','vec3(.004,.05,.025)'],['vec3(.6,.075,.008)','vec3(.04,.4,.2)'],['vec3(1.,.24,.03)','vec3(.25,.92,.52)'],['vec3(1.,.28,.06)','vec3(.25,.85,.5)'],['vec3(1.,.6,.36)','vec3(.62,1.,.76)'],['vec3(1.,.36,.1)','vec3(.3,.9,.56)'],['vec3(.92,.18,.03)','vec3(.1,.66,.36)'],['vec3(1.,.4,.16)','vec3(.3,.95,.6)'],['vec3(1.,.88,.72)','vec3(.85,1.,.9)'],['vec3(1.,.55,.4)','vec3(.5,1.,.72)'],['vec3(1.,.86,.72)','vec3(.86,1.,.9)'],['vec3(1.,.78,.6)','vec3(.76,1.,.86)']]

const cache = new Map<string, string>()

export const ORB_FRAMES = 64

/** Returns a data URL of the sprite sheet, or '' if WebGL is unavailable. */
export function getOrbSprite(variant: OrbVariant, px: number): string {
  const key = `${variant}-${px}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  cache.set(key, '')
  try {
    const c = document.createElement('canvas')
    c.width = c.height = px
    const gl = c.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true })
    if (!gl) return ''
    let fs = FRAG
    if (variant === 'green') GREEN_SWAP.forEach(([a, b]) => { fs = fs.split(a).join(b) })
    const sh = (type: number, src: string) => {
      const o = gl.createShader(type)
      if (!o) throw new Error('shader')
      gl.shaderSource(o, src); gl.compileShader(o)
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'compile')
      return o
    }
    const pr = gl.createProgram()
    if (!pr) return ''
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'))
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(pr); gl.useProgram(pr)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'a')
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const ut = gl.getUniformLocation(pr, 't')
    gl.uniform2f(gl.getUniformLocation(pr, 'res'), px, px)
    const sheet = document.createElement('canvas')
    sheet.width = px * ORB_FRAMES; sheet.height = px
    const ctx = sheet.getContext('2d')
    if (!ctx) return ''
    for (let i = 0; i < ORB_FRAMES; i++) {
      gl.viewport(0, 0, px, px); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(ut, (i / ORB_FRAMES) * Math.PI * 2); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      ctx.drawImage(c, i * px, 0)
    }
    const url = sheet.toDataURL('image/png')
    cache.set(key, url)
    return url
  } catch {
    return ''
  }
}
