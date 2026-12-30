// The globe. It draws what the engine answers, at positions the engine gives, and works out no
// orbit and no angle of its own. CesiumJS's Earth-fixed axes are the engine's, in metres.

import "@cesium/engine/Source/Widget/CesiumWidget.css";

import {
  BoundingSphere,
  buildModuleUrl,
  Cartesian2,
  Cartesian3,
  Cartographic,
  CesiumWidget,
  Color,
  Ellipsoid,
  HeadingPitchRange,
  ImageryLayer,
  LabelCollection,
  LabelStyle,
  Material,
  Math as CesiumMath,
  Matrix4,
  PointPrimitiveCollection,
  PolylineCollection,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  TileMapServiceImageryProvider,
  Transforms,
} from "@cesium/engine";

import type { Moment, Vector } from "./engine";

// The package's typings export these two as values only.
type Point2 = InstanceType<typeof Cartesian2>;
type Point3 = InstanceType<typeof Cartesian3>;

const metres = ([x, y, z]: Vector) => new Cartesian3(x * 1000, y * 1000, z * 1000);

const COLOURS = {
  can: Color.fromCssColorString("#7fe3d4"),
  cannot: Color.fromCssColorString("#9aa5ad"),
  chosen: Color.fromCssColorString("#ffb84d"),
  target: Color.fromCssColorString("#ffffff"),
  edge: Color.fromCssColorString("#10201f"),
};

/** What is drawn for one chosen satellite at one moment. */
export interface Scene {
  index: number;
  name: string;
  moment: Moment;
  /** Positions before and after the moment, in order of time. */
  track: Vector[];
}

export class Globe {
  private readonly widget: CesiumWidget;
  private readonly points = new PointPrimitiveCollection();
  private readonly labels = new LabelCollection();
  private readonly lines = new PolylineCollection();
  private readonly marks = new PointPrimitiveCollection();
  private chosen: number | null = null;
  private can: boolean[] = [];

  constructor(
    container: HTMLElement,
    count: number,
    positions: () => Float64Array,
    onPick: (latitude: number, longitude: number) => void,
  ) {
    this.widget = new CesiumWidget(container, {
      // No account and no token: the Earth comes from the page's own files.
      baseLayer: ImageryLayer.fromProviderAsync(
        TileMapServiceImageryProvider.fromUrl(buildModuleUrl("Assets/Textures/NaturalEarthII")),
      ),
      scene3DOnly: true,
      shouldAnimate: false,
    });
    const { scene, camera } = this.widget;
    for (const layer of [this.lines, this.marks, this.points, this.labels]) {
      scene.primitives.add(layer);
    }
    for (let i = 0; i < count; i++) {
      this.points.add({ pixelSize: 6, color: COLOURS.can, outlineColor: COLOURS.edge, outlineWidth: 1 });
    }
    camera.setView({ destination: Cartesian3.fromDegrees(10, 25, 19_000_000) });

    // A step of the picture: ask the engine where everything is at the page's time.
    scene.preUpdate.addEventListener(() => {
      const p = positions();
      for (let i = 0; i < count; i++) {
        const point = this.points.get(i);
        const known = !Number.isNaN(p[3 * i]);
        point.show = known;
        if (known) point.position = metres([p[3 * i], p[3 * i + 1], p[3 * i + 2]]);
      }
    });

    new ScreenSpaceEventHandler(scene.canvas).setInputAction(
      (event: { position: Point2 }) => {
        const point = camera.pickEllipsoid(event.position, Ellipsoid.WGS84);
        if (!point) return; // The sky was clicked.
        const at = Cartographic.fromCartesian(point);
        onPick(CesiumMath.toDegrees(at.latitude), CesiumMath.toDegrees(at.longitude));
      },
      ScreenSpaceEventType.LEFT_CLICK,
    );
  }

  /** Colours each satellite by whether it has an opportunity. */
  setCan(can: boolean[]) {
    this.can = can;
    can.forEach((_, i) => this.paintPlain(i));
    if (this.chosen !== null) this.paintChosen(this.chosen);
  }

  setTarget(latitude: number, longitude: number, move: boolean) {
    this.marks.removeAll();
    this.marks.add({
      position: Cartesian3.fromDegrees(longitude, latitude),
      pixelSize: 11,
      color: Color.TRANSPARENT,
      outlineColor: COLOURS.target,
      outlineWidth: 3,
    });
    if (move) {
      const height = Math.max(this.widget.camera.positionCartographic.height, 8_000_000);
      this.fly(() =>
        this.widget.camera.flyTo({
          destination: Cartesian3.fromDegrees(longitude, latitude, height),
          duration: this.duration(),
        }),
      );
    }
  }

  /** Draws the line of sight, the vertical at the target and a piece of the path. */
  choose(scene: Scene | null) {
    this.lines.removeAll();
    this.labels.removeAll();
    if (this.chosen !== null) this.paintPlain(this.chosen);
    this.chosen = scene?.index ?? null;
    if (!scene) return;

    const { moment } = scene;
    const satellite = metres(moment.satellite_position_km);
    const target = metres(moment.target_position_km);
    const up = Cartesian3.multiplyByScalar(metres(moment.vertical), 400, new Cartesian3());
    const top = Cartesian3.add(target, up, new Cartesian3());

    const line = (positions: Point3[], width: number, material: Material) =>
      this.lines.add({ positions, width, material });
    line([satellite, target], 2.5, Material.fromType("Color", { color: COLOURS.chosen }));
    line(
      [target, top],
      1.5,
      Material.fromType("PolylineDash", { color: COLOURS.target, dashLength: 10 }),
    );
    line(
      scene.track.map(metres),
      9,
      Material.fromType("PolylineArrow", { color: COLOURS.chosen.withAlpha(0.75) }),
    );
    this.labels.add({
      position: satellite,
      text: scene.name,
      font: "600 14px system-ui, sans-serif",
      style: LabelStyle.FILL_AND_OUTLINE,
      fillColor: COLOURS.chosen,
      outlineColor: COLOURS.edge,
      outlineWidth: 4,
      pixelOffset: new Cartesian2(12, -12),
    });
    this.paintChosen(scene.index);

    // Look from behind and above, along the path: then the satellite's right is on the right.
    const sphere = BoundingSphere.fromPoints([satellite, target, top]);
    const toLocal = Matrix4.inverseTransformation(
      Transforms.eastNorthUpToFixedFrame(sphere.center),
      new Matrix4(),
    );
    const velocity = Matrix4.multiplyByPointAsVector(
      toLocal,
      metres(moment.satellite_velocity_km_s),
      new Cartesian3(),
    );
    const heading = Math.atan2(velocity.x, velocity.y);
    this.fly(() =>
      this.widget.camera.flyToBoundingSphere(sphere, {
        duration: this.duration(),
        offset: new HeadingPitchRange(heading, CesiumMath.toRadians(-28), sphere.radius * 4.5),
      }),
    );
  }

  private paintPlain(index: number) {
    const point = this.points.get(index);
    point.pixelSize = 6;
    point.color = (this.can[index] ?? true) ? COLOURS.can : COLOURS.cannot;
  }

  private paintChosen(index: number) {
    const point = this.points.get(index);
    point.pixelSize = 11;
    point.color = COLOURS.chosen;
  }

  private fly(go: () => void) {
    this.widget.camera.cancelFlight();
    go();
  }

  private duration() {
    return matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1.2;
  }
}
