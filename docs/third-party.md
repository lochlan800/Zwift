# Things in the game made by other people

## People (crowd, pavements, the rider): Microsoft Rocketbox avatar library

The bodies, clothes, faces and recorded movements in `src/people/cast.bin` come from the
[Microsoft Rocketbox avatar library](https://github.com/microsoft/Microsoft-Rocketbox). They were changed for the game:
fewer bones and triangles, smaller pictures, a natural half smile, recolourable clothes, printed words painted out
(see `tools/people`).

The rider in `src/ride/rider.bin` (`Sports_Male_01`) comes from the same library: the body, face and skin. It was folded into a
riding position, its calves, thighs and arms were reshaped (see `tools/rider/legs.py`), and it wears cycling kit, helmet, glasses, gloves and shoes made for this game (see `tools/rider`).

The library is under the MIT licence:

> MIT License
>
> Copyright (c) 2020 Microsoft
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

The same notice is inside the game's page itself (a comment in `index.html`), because the page is what people receive.

## Dogs: the dog in dm_control

The four dogs in `src/people/dogs.bin` are made from the skin and bones of the dog in
[dm_control](https://github.com/google-deepmind/dm_control) (`dog_skin.skn`, version 1.0.54),
Copyright 2020 The dm_control Authors, under the Apache License 2.0 (full text: `docs/licenses/apache-2.0.txt`).

What was changed (see `tools/dogs`): the hound was reshaped into a Labrador, a lurcher, a German shepherd and a terrier, given
eyeballs, collars, painted hair and new coat patterns, and brought down to fewer bones and triangles. The original picture is not
used. The way they walk is worked out in `src/people/dogs.js` and does not come from dm_control.

The notice and the whole licence are also inside the game's page (a comment in `index.html`), because the page is what people receive.

## Cars, van, camper and buses: vehicles of the CARLA simulator

The eleven vehicles in `src/cars/cars.bin` are made from vehicles of the [CARLA simulator](https://carla.org)
([source](https://github.com/carla-simulator/carla)). CARLA's own assets are published under the
[Creative Commons Attribution 4.0 International licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

What was changed (see `tools/cars`): badges, lettering and the original number plates were taken off; the steering wheel sits on the
right and the number plates are British and made up; lamps, grilles, wheels and colours are new or repainted; the photo-like pictures of
the older cars are not used, only their shapes and plain average colours; the shading is worked out again; every vehicle was brought
down from some 15,000-136,000 triangles to three light versions. The makers of the real vehicles have nothing to do with this game.

The man and the woman at the wheel come from the Microsoft Rocketbox avatar library (MIT licence, above), sat down by `tools/cars/driver.py`.

The street that is mirrored in the paint (`src/cars/street.webp`) was photographed inside this game (`tools/cars/street.py`).
