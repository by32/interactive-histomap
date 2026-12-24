import * as THREE from 'three'
import { drawnHeight, clampToStrip, KOLONOS } from './terrain'
import { CAMERA_FOV, PERSIAN_FILES } from './script'
import { FILM_CHAPTERS } from './film'
import { smoothstep } from './timeline'

const ramp = (start: number, end: number, t: number) => smoothstep(THREE.MathUtils.clamp((t-start)/(end-start),0,1))
export const hash = (i: number) => { const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x) }
/** seconds a struck man takes to reach the ground */
export const FALL_SECONDS = 1.1

/**
 * When figure i is struck down, or Infinity. Schematic, never a claim to exact
 * casualties: the attackers' front ranks pay most, the Greek line a little until
 * its last morning, and the last volley ends it (Herodotus 7.210-225).
 */
export function fallTime(time: number, id: string, i: number): number {
  const greek = id==='spartans'||id==='thespians'
  const rank = Math.floor(i/(PERSIAN_FILES[id]??1))
  const struck = (odds: readonly number[], from: number, to: number) =>
    hash(i+57) < (odds[rank]??0) ? from+hash(i+91)*(to-from) : Infinity
  if (time>=16 && time<32) {
    if (id==='medes') return struck([.55,.32,.16,.06],23,31.5)
    if (id==='spartans' && hash(i+5)<.05) return 25+hash(i+91)*6
  } else if (time>=32 && time<48) {
    // none until the Spartans turn on them: a body does not march
    if (id==='immortals') return struck([.5,.34,.18,.06],41.2,47.5)
  } else if (time>=48 && time<60) {
    if (id==='medes') return struck([.5,.32,.16,.06],54,59.6)
    if (id==='thespians' && hash(i+5)<.05) return 54.5+hash(i+91)*5
  } else if (time>=120 && time<148) {
    if (id==='host') return struck([.62,.45,.28,.14,.05],125.6,147)
    if (greek && hash(i+13)<.22) return 129+hash(i+31)*17
  } else if (time>=148 && greek) {
    // the dead of the morning lie among the last defenders
    if (hash(i+13)<.22) return 145
    return hash(i+23)<.16 ? 152+hash(i+41)*11 : 165.6+hash(i+41)*8
  }
  return Infinity
}

/** The moment that decides where a man is: now, or for the fallen the moment he was struck. */
export function standsAt(time: number, id: string, i: number): number {
  const struck = fallTime(time,id,i)
  if (time<=struck) return time
  return Math.max(struck, FILM_CHAPTERS.findLast((c) => time>=c.time)!.time)
}

/** Schematic combat. x = engagement, y = fall, z = surrender, w = broken spear / drawn sword.
 * No integration, random calls or mutable death state: seeking restores everything.
 */
export function battlePose(time: number, id: string, i: number, x: number, out: THREE.Vector4) {
  out.set(0,0,0,0)
  const greek = id==='spartans'||id==='thespians'
  // men within reach fight; the ranks behind lower their spears and press up to them
  const near = (contact: number, reach: number) => {
    const d=Math.abs(x-contact)
    return d<reach ? 1 : d<reach*2.4 ? .18+.3*hash(i+71) : 0
  }
  if (time>=16 && time<32 && (id==='spartans'||id==='medes')) {
    out.x=ramp(19.5,22.5,time)*near(-121,8)
  } else if(time>=32 && time<48 && (id==='spartans'||id==='immortals')) {
    out.x=time<41 ? (1-ramp(35,36,time))*near(-121,8) : ramp(41,41.8,time)*near(-113.5,8)
  } else if(time>=48 && time<60 && (id==='thespians'||id==='medes')) {
    out.x=ramp(50.5,53.5,time)*near(-121,8)
  }
  if(time>=120 && time<148 && (greek||id==='host')) {
    out.x=ramp(122,125.5,time)*near(-340,10)
    if(greek)out.w=ramp(131+hash(i+3)*7,133+hash(i+3)*7,time)
  }
  if(time>=148 && greek) {
    out.x=time<164?.25+.3*hash(i+71):.12
    out.w=1
  }
  if(time>=148 && id==='thebans')out.z=ramp(148,152,time)
  const struck=fallTime(time,id,i)
  // most are never struck: Infinity has no ramp
  if(time>struck)out.y=ramp(struck,struck+FALL_SECONDS,time)
  if(time>=176 && greek)out.y=1
  out.x*=1-out.y
  return out
}

/** the most arrows ever in the air and in the ground at once */
export const ARROWS = 900

interface Volley { from: number; until: number; count: number; shot: (i: number, from: THREE.Vector3, to: THREE.Vector3) => void; launched: (i: number) => number; arc: number }
const VOLLEYS: readonly Volley[] = [
  // the Immortals shoot at the Phocians from the path (7.218)
  {
    from: 84.8, until: 96, count: 380, arc: 22,
    launched: (i) => 84.8+hash(i+4)*7,
    shot(i, from, to) {
      from.set(270+hash(i+51)*50,0,1420+hash(i+75)*22)
      to.set(330+hash(i+27)*90,0,1486+hash(i+22)*60)
    },
  },
  // the mound under missiles from both sides (7.225): they stay where they fall
  {
    from: 164, until: 192.001, count: ARROWS, arc: 30,
    launched: (i) => 164.1+hash(i+4)**.8*9.2,
    shot(i, from, to) {
      const side=i%2?-1:1, a=(hash(i+9)-.5)*2.1, r=66+hash(i+51)*34
      from.set(KOLONOS.x+side*Math.cos(a)*r,0,KOLONOS.z+Math.sin(a)*r)
      from.z=clampToStrip(from.x,from.z)
      const b=hash(i+19)*Math.PI*2, s=Math.sqrt(hash(i+12))*31
      to.set(KOLONOS.x+Math.cos(b)*s,0,KOLONOS.z+Math.sin(b)*s)
    },
  },
]
/** seconds an arrow is in the air */
const FLIGHT = 2.3
const SHAFT = 0.021
/** radians across one line of a 720-line picture */
const LINE = (2 * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2))) / 720
/** An arrow is a quarter of a pixel thick at the film's distances: it is drawn at least this many lines wide, flying and stuck. */
const FLYING = 0.85, STUCK = 0.5
/** An arrow is this long, metres: as long to these men as theirs were to them. In flight it is drawn a little longer, for the way it goes while a shutter is open. */
const LENGTH = 1.2, SMEAR = 1.2

/** Arrows on ballistic arcs, standing in the ground where they land. */
export class BattleEffects {
  readonly root = new THREE.Group()
  readonly arrows: THREE.InstancedMesh
  private matrix = new THREE.Matrix4()
  private rotation = new THREE.Quaternion()
  private position = new THREE.Vector3()
  private direction = new THREE.Vector3()
  private from = new THREE.Vector3()
  private to = new THREE.Vector3()
  private up = new THREE.Vector3(0,1,0)
  private scale = new THREE.Vector3(1,1,1)

  constructor() {
    this.root.name='battle-effects'
    // a cane shaft with its head forward (+y) and flights behind
    const shaft=new THREE.CylinderGeometry(SHAFT,SHAFT,LENGTH,4).toNonIndexed()
    const head=new THREE.ConeGeometry(.032,.16,4).translate(0,LENGTH/2+.05,0).toNonIndexed()
    const fletch=[0,1].map((k)=>new THREE.PlaneGeometry(.075,.3).translate(0,.15-LENGTH/2,0).rotateY(k*Math.PI/2).toNonIndexed())
    const parts:[THREE.BufferGeometry,number][]=[[shaft,0x6e5638],[head,0x4a3c2a],[fletch[0],0xd8d0bd],[fletch[1],0xd8d0bd]]
    this.arrows=new THREE.InstancedMesh(paintParts(parts),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide}),ARROWS)
    this.arrows.frustumCulled=false
    this.arrows.castShadow=true
    this.arrows.name='battle-arrows'
    this.arrows.count=0
    this.root.add(this.arrows)
  }

  /** `eye` is the camera's place, for how thick to draw them */
  sample(time: number, active: boolean, eye?: THREE.Vector3) {
    const volley=active?VOLLEYS.find((v)=>time>=v.from&&time<v.until):undefined
    this.root.visible=Boolean(volley)
    this.arrows.count=0
    if(!volley)return
    for(let i=0;i<volley.count;i++) {
      const u=(time-volley.launched(i))/FLIGHT
      if(u<0)continue
      volley.shot(i,this.from,this.to)
      const {from,to}=this
      from.y=drawnHeight(from.x,from.z)+2.7
      to.y=drawnHeight(to.x,to.z)
      const v=Math.min(1,u), arc=volley.arc*(.8+.4*hash(i+33))
      this.position.lerpVectors(from,to,v)
      this.position.y+=4*arc*v*(1-v)
      this.direction.set(to.x-from.x,to.y-from.y+4*arc*(1-2*v),to.z-from.z).normalize()
      const wide=eye?Math.min(6,Math.max(1,this.position.distanceTo(eye)*LINE*(u<1?FLYING:STUCK)/(2*SHAFT))):1
      this.scale.set(wide,u<1?SMEAR:1,wide)
      // stuck: the head buried, the shaft standing where it struck
      if(u>=1)this.position.addScaledVector(this.direction,-.3-.16*hash(i+61))
      this.rotation.setFromUnitVectors(this.up,this.direction)
      this.matrix.compose(this.position,this.rotation,this.scale)
      this.arrows.setMatrixAt(this.arrows.count++,this.matrix)
    }
    this.arrows.instanceMatrix.needsUpdate=true
  }
}

/** joins parts into one geometry, each its own flat colour */
function paintParts(parts: [THREE.BufferGeometry, number][]) {
  const position: number[]=[], normal: number[]=[], colour: number[]=[]
  const c=new THREE.Color()
  for(const [g,hex] of parts) {
    c.setHex(hex)
    position.push(...g.getAttribute('position').array)
    normal.push(...g.getAttribute('normal').array)
    for(let i=0;i<g.getAttribute('position').count;i++)colour.push(c.r,c.g,c.b)
  }
  const out=new THREE.BufferGeometry()
  out.setAttribute('position',new THREE.Float32BufferAttribute(position,3))
  out.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3))
  out.setAttribute('color',new THREE.Float32BufferAttribute(colour,3))
  return out
}
