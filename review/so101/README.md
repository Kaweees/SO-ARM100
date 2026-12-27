# SO-101 review figures

These figures use the simulation assets and joint frames in [TheRobotStudio/SO-ARM100 at 141aea7](https://github.com/TheRobotStudio/SO-ARM100/tree/141aea7bcac2744d92998e30268c413202a56f96/Simulation/SO101). The [repository license](../../LICENSE) covers the source model. Dimensions describe the digital assembly. Physical fit has not been measured.

Open `so101-comparison.html` from [the viewer archive](./so101-comparison.zip) in a browser. Drag either 3D model to rotate both views together.

## Mesh repair

The edge detail shows the faces incident on one edge of the holder. Removing the two coincident, oppositely wound triangles leaves the other STL records unchanged.

![The holder edge has four incident triangles before the repair and two afterward.](./mesh.png)

## J2 fit

The figure uses the default follower MJCF and the same closed holder for both solid intersections. The motor stays fixed. Moving the holder 0.10 mm along shoulder-local Y aligns the seat. The rear pad still intersects the holder.

![Sections at Z = −30 mm show a flush seat and a remaining 0.40 mm overlap at the rear pad.](./fit.png)

![Only the material common to the motor and holder, before and after the shift.](./overlap.png)

## Calibration

The wrist roll limits illustrate why model zero and the midpoint of the declared range can differ. The documentation change leaves the model and encoder readings unchanged.

![The revised calibration text and the wrist roll midpoint of +0.04868 rad.](./calibration.png)
