import * as THREE from 'three'
import { FILM_CHAPTERS, UNIT_KEYS } from './film'
import { FEINT, GATE } from './script'
import { GALLEY, ROYAL, THRONE_AT } from './support'
import { pathAt } from './units'
import { cliffFoot, heightAt, drawnHeight, shoreline, stripZ } from './terrain'
import { interval, smoothstep, clampTime, FILM_DURATION } from './timeline'

/** the higher of the ground's smooth shape and the mesh that draws it */
const ground = (x: number, z: number) => Math.max(heightAt(x, z), drawnHeight(x, z))

/** where the king's seat stands */
const throneSpot = () => {
  const { x, behind } = THRONE_AT, z = cliffFoot(x) + behind
  return { x, y: drawnHeight(x, z), z }
}

/** Grounded, authored shots for the complete battle, sampled from the shared clock. */
export class FilmCamera {
  private direction = new THREE.Vector3()

  sample(time: number, position: THREE.Vector3, target: THREE.Vector3) {
    const t = clampTime(time)
    const chapter = FILM_CHAPTERS.findLastIndex(c => t >= c.time)
    const shot = FILM_CHAPTERS[chapter]
    const duration = (FILM_CHAPTERS[chapter + 1]?.time ?? FILM_DURATION) - shot.time
    const u = Math.min(1, (t - shot.time) / duration)
    const eased = smoothstep(u)
    const key = interval(UNIT_KEYS, t)
    const from = key.from.units.immortals
    const to = key.to.units.immortals
    const head = from.kind === 'column' && to.kind === 'column'
      ? THREE.MathUtils.lerp(from.t1, to.t1, key.progress) : .3
    if (shot.id === 'camp') {
      // over the road through the camp, the Medes coming on, and up until the whole host lies below
      target.set(ROYAL.x + 40 - eased * 30, heightAt(ROYAL.x, ROYAL.z) + 8, ROYAL.z - 60 - eased * 34)
      position.set(-2606 + eased * 46, 0, -368 + eased * 40)
      position.y = heightAt(position.x, position.z) + 9 + Math.pow(eased, 1.4) * 62
    } else if (shot.id === 'shore') {
      // off the water, past the galley's stem to the tents behind her
      const sea = shoreline(GALLEY.x)
      target.set(GALLEY.x + 6 + eased * 40, 5, sea - 6 + eased * 66)
      position.set(GALLEY.x + 52 + eased * 44, 7 + eased * 17, sea - 50 - eased * 6)
    } else if (shot.id === 'throne') {
      // at the king's shoulder, looking past him to the fight he is watching
      const x = GATE + FEINT.ground, z = stripZ(x, .5), seat = throneSpot()
      const away = Math.hypot(x - seat.x, z - seat.z), ahead = this.direction.set((x - seat.x) / away, 0, (z - seat.z) / away)
      const back = 8.6 - eased * 2.4, side = 11.6 - eased * 2.6
      position.set(seat.x - ahead.x * back - ahead.z * side, seat.y + 6.4 - eased * .4, seat.z - ahead.z * back + ahead.x * side)
      // between the two of them, so he stands at the left of the picture and the armies at the right
      const king = Math.atan2(seat.z + ahead.z * 2 - position.z, seat.x + ahead.x * 2 - position.x), fight = Math.atan2(z - position.z, x - position.x), aim = fight + (king - fight) * .5
      const reach = Math.hypot(x - position.x, z - position.z)
      target.set(position.x + Math.cos(aim) * reach, heightAt(x, z) + 1, position.z + Math.sin(aim) * reach)
    } else if (shot.id === 'gates') {
      const z = stripZ(-60,.5)
      target.set(-60,heightAt(-60,z)+3,z)
      position.set(-680+eased*320,430-eased*235,z-850+eased*430)
    } else if (shot.id === 'medes' || shot.id === 'immortals') {
      // low off the water's edge, along the line where the two fronts meet, and back with the feigned retreat
      const back = smoothstep(Math.max(0, Math.min(1, (t - shot.time - FEINT.runs) / (FEINT.meets - FEINT.runs))))
      const x = shot.id === 'immortals' ? GATE + back * FEINT.ground : GATE - 3
      const z = stripZ(x,.5)
      target.set(x,heightAt(x,z)+2.4,z)
      position.set(x-22+eased*38,target.y+7.5+eased*6,z-30-eased*10)
    } else if (shot.id === 'day-two') {
      // over the shoulders of the Greek line as the Medes come on again
      const x = -128, z = stripZ(x,.5)
      target.set(x,heightAt(x,z)+2.2,z+2)
      position.set(x+33-eased*7,target.y+8.5+eased*3,z-15-eased*13)
    } else if (shot.id === 'night' || shot.id === 'ridge' || shot.id === 'dawn') {
      const mountainShot = shot.id === 'night' ? 0 : shot.id === 'ridge' ? 1 : 2
      // Follow a real part of the column rather than an empty point on the map.
      pathAt(Math.max(0, head - (mountainShot === 1 ? .10 : .025)), target, this.direction)
      // the men stand on the mesh's flat facets: eased over a few steps, so the view never jolts from one to the next
      target.y = 2.4
      for (const along of [-12, -6, 0, 6, 12]) target.y += drawnHeight(target.x + this.direction.x * along, target.z + this.direction.z * along) / 5
      const side = mountainShot === 0 ? 27 + eased * 18 : mountainShot === 1 ? 170 + eased * 140 : 60 - eased * 18
      const behind = mountainShot === 0 ? -23 + eased * 28 : mountainShot === 1 ? 100 - eased * 180 : 22
      const lift = mountainShot === 0 ? 11 + eased * 8 : mountainShot === 1 ? 150 + eased * 110 : 35 - eased * 11
      position.set(target.x - this.direction.z * side + this.direction.x * behind,
        target.y + lift,
        target.z + this.direction.x * side + this.direction.z * behind)
    } else if (shot.id === 'withdrawal') {
      const a = key.from.units.allies, b = key.to.units.allies
      const x = a.kind === 'coastal-column' && b.kind === 'coastal-column'
        ? THREE.MathUtils.lerp(a.head,b.head,key.progress) - 105 : 720 + eased * 210
      const z = stripZ(x,.4)
      target.set(x,heightAt(x,z)+2.5,z)
      position.set(x+34, heightAt(x,z)+23+eased*20,z-70)
    } else if (shot.id === 'stay') {
      const x=-40+eased*10, z=stripZ(x,.5)
      target.set(x,heightAt(x,z)+2,z)
      const distance = 25 + Math.pow(u,3) * 300
      position.set(x-distance, target.y+12+Math.pow(u,3)*155,z-distance*.62)
    } else if (shot.id === 'advance' || shot.id === 'leonidas') {
      const a=key.from.units.spartans, b=key.to.units.spartans
      const x=a.kind==='block' && b.kind==='block' ? THREE.MathUtils.lerp(a.x,b.x,key.progress)-8 : -337
      const close=shot.id==='leonidas'
      const z=stripZ(x,close?.40:.55)
      target.set(x,heightAt(x,z)+2,z)
      position.set(x-24+eased*34,target.y+(close?7.5:14)+eased*5,z-(close?27:46))
    } else if (shot.id === 'kolonos') {
      const x=325+eased*25,z=-125
      target.set(x,heightAt(x,z)+2,z)
      position.set(x-78+eased*30,target.y+30+eased*28,z-118-eased*35)
    } else if (shot.id === 'missiles') {
      target.set(350,heightAt(350,-125)+2,-125)
      position.set(350-55+eased*105,target.y+20+eased*26,-205-eased*50)
    } else {
      target.set(350,heightAt(350,-125)+2,-125)
      position.set(430+eased*700,target.y+75+eased*690,-340-eased*1150)
    }
    const horizontal=Math.hypot(target.x-position.x,target.z-position.z)
    position.y=Math.max(position.y,ground(position.x,position.z)+(shot.id === 'throne' ? 2.4 : 5.5),target.y+horizontal*.04)
    for(let i=1;i<64;i++) {
      const f=i/64
      const x=THREE.MathUtils.lerp(position.x,target.x,f), z=THREE.MathUtils.lerp(position.z,target.z,f)
      position.y=Math.max(position.y,(ground(x,z)+1.3-target.y*f)/(1-f))
    }
  }
}
