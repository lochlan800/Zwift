# Things in the game made by other people

## People (crowd, pavements, the rider): Microsoft Rocketbox avatar library

The bodies, clothes, faces and recorded movements in `src/people/cast.bin` come from the
[Microsoft Rocketbox avatar library](https://github.com/microsoft/Microsoft-Rocketbox). They were changed for the game:
fewer bones and triangles, smaller pictures, a natural half smile, recolourable clothes, printed words painted out
(see `tools/people`).

The rider in `src/ride/rider.bin` (`Sports_Male_01`) comes from the same library: the body, face and skin. It was folded into a
riding position, and wears cycling kit, helmet, glasses, gloves and shoes made for this game (see `tools/rider`).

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
