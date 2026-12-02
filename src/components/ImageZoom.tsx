import { Image } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, View, type GestureResponderEvent } from 'react-native';
import { fichier } from '../lib/docs';

const MAX = 5;
const DOUBLE = 2.5;

type Doigt = { pageX: number; pageY: number };
const ecart = (t: readonly Doigt[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Image en plein cadre que l'on peut agrandir : pincer pour zoomer (jusqu'à ×5),
 * glisser à un doigt une fois zoomé, double-tap pour zoomer sur un point ou revenir.
 * `cle` change quand on passe à une autre image : le zoom repart de zéro.
 */
export function ImageZoom({ source, cle }: { source: string; cle?: string }) {
  const [boite, setBoite] = useState({ w: 0, h: 0 });
  const echelle = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const etat = useRef({ e: 1, x: 0, y: 0, e0: 1, x0: 0, y0: 0, d0: 0, tap: 0, bouge: false }).current;
  const dims = useRef(boite);
  dims.current = boite;

  const appliquer = (e: number, x: number, y: number, anime = false) => {
    const mx = (dims.current.w * (e - 1)) / 2;
    const my = (dims.current.h * (e - 1)) / 2;
    etat.e = e; etat.x = borne(x, -mx, mx); etat.y = borne(y, -my, my);
    if (anime) {
      Animated.parallel([
        Animated.spring(echelle, { toValue: etat.e, useNativeDriver: true, friction: 8 }),
        Animated.spring(tx, { toValue: etat.x, useNativeDriver: true, friction: 8 }),
        Animated.spring(ty, { toValue: etat.y, useNativeDriver: true, friction: 8 }),
      ]).start();
    } else {
      echelle.setValue(etat.e); tx.setValue(etat.x); ty.setValue(etat.y);
    }
  };

  // nouvelle image : page entière
  const derniere = useRef(cle);
  if (derniere.current !== cle) { derniere.current = cle; etat.e = 1; etat.x = 0; etat.y = 0; echelle.setValue(1); tx.setValue(0); ty.setValue(0); }

  const geste = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length >= 2 || etat.e > 1.01,
    onPanResponderTerminationRequest: () => etat.e <= 1.01,
    onPanResponderGrant: (e: GestureResponderEvent) => {
      etat.e0 = etat.e; etat.x0 = etat.x; etat.y0 = etat.y; etat.bouge = false;
      const t = e.nativeEvent.touches;
      etat.d0 = t.length >= 2 ? ecart(t) : 0;
    },
    onPanResponderMove: (e, g) => {
      const t = e.nativeEvent.touches;
      if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) etat.bouge = true;
      if (t.length >= 2) {
        etat.bouge = true;
        if (!etat.d0) { etat.d0 = ecart(t); etat.e0 = etat.e; etat.x0 = etat.x; etat.y0 = etat.y; return; }
        const e2 = borne(etat.e0 * (ecart(t) / etat.d0), 1, MAX);
        appliquer(e2, etat.x0 * (e2 / etat.e0), etat.y0 * (e2 / etat.e0));
      } else if (etat.e > 1.01 && !etat.d0) {
        appliquer(etat.e, etat.x0 + g.dx, etat.y0 + g.dy);
      }
    },
    onPanResponderRelease: (e) => {
      etat.d0 = 0;
      if (!etat.bouge) {
        const maintenant = Date.now();
        if (maintenant - etat.tap < 280) {
          etat.tap = 0;
          if (etat.e > 1.01) appliquer(1, 0, 0, true);
          else {
            // le point touché reste sous le doigt
            const px = e.nativeEvent.locationX - dims.current.w / 2;
            const py = e.nativeEvent.locationY - dims.current.h / 2;
            appliquer(DOUBLE, (1 - DOUBLE) * px, (1 - DOUBLE) * py, true);
          }
        } else etat.tap = maintenant;
        return;
      }
      if (etat.e < 1.05) appliquer(1, 0, 0, true);
    },
    onPanResponderTerminate: () => { etat.d0 = 0; },
  }), []);

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setBoite({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...geste.panHandlers}>
      <Animated.View style={{ flex: 1, transform: [{ translateX: tx }, { translateY: ty }, { scale: echelle }] }} pointerEvents="none">
        <Image source={fichier(source)} style={{ flex: 1 }} contentFit="contain" transition={120} allowDownscaling={false} />
      </Animated.View>
    </View>
  );
}
