# 홈 삽화

내장 imagegen(이미지 생성) 도구로 가로 그림을 만든 뒤, 그 그림을 참조해 세로 구도를 만들었습니다. cwebp로 두 이미지를 WebP 형식으로 변환했습니다. 헤더와 브라우저 탭에서 쓰는 [고양이 아이콘](../apps/web/public/cat.svg)은 별도의 SVG입니다.

## [가로 화면](../apps/web/public/images/meadow.webp)

아래는 원본 prompt(생성 지시문)입니다.

```text
Use case: illustration-story
A single beautiful wide 16:9 landscape illustration as a full-screen website background, edge to edge, no text anywhere. A serene bright clear summer day in a vast gentle green wildflower meadow under an expansive soft pastel sky blue sky. Hand-painted 2D Japanese animation background with charming, art directed picture-book simplicity. Airy, luminous and fresh. Wide landscape framing with a very low horizon. Sumptuous cumulus clouds painted cream white with soft powder blue undersides billow in from the extreme left and right edges, framing a BIG CLEAR EMPTY AREA of soft light blue sky in the central upper 62% of the picture. The blue softly lightens from light azure at top to pale robin egg blue at the horizon. A couple of tiny distant soaring swallows off to the right of the clear area. The gently rolling rich grassy green hill occupies the BOTTOM 29% of the frame with delicate golden sunlit blades, tiny white daisies and sunny yellow wildflowers, small shrubs, long soft shadows. Overlapping hazy blue-green mountains, a few remote trees and forest in the distance, subtle depth.
The one special focal detail is a small adorable original white cat with a simple rounded silhouette, black dot eyes, tiny pink ear interiors, fine dark ink outline, and a windswept cobalt-blue scarf. The little cat sits upright facing the viewer, a little to the side, happily reading a deep blue open book held in both paws on a small cream picnic cloth in the grass. A tiny stack of two books by its side. Place the cat EXACTLY at horizontal center, low in the scene: top of ears at 64% down the image, its feet at 87% down the image. Cat should be distinct and cute, keep that small scale. Visible meadow below it. The whole relaxed illustration has confident anime cel shapes, subtle painterly brushwork and light analog grain. No elements in front of the cat. No people, no buildings, no letters, no typography, no logos, no UI or borders. Prioritize the composition: CENTRAL SKY COMPLETELY CLEAR FOR COPY from the very top to 60% down. Landscape goes from edge to edge.
```

## [세로 화면](../apps/web/public/images/meadow-portrait.webp)

아래는 가로 그림을 참조한 prompt(생성 지시문)입니다.

```text
Recompose this original scene into a full-bleed tall 9:16 PORTRAIT aspect ratio for a mobile phone wallpaper. Keep precisely this same white reading cat, its face, the waving blue scarf, blanket, books, mountains, swallows, daisies, fresh bright lush meadow, same cheerful palette and the same subtle painterly Japanese animation background style. Keep the CAT SMALL AND LOW, sitting at bottom center with its ears about 67% down and feet 87% down. Keep the grassy hill at bottom 28%. The hazy layers of mountains, small distant trees and plump cream-white cumulus clouds flowing in from left and right edges are important, extend them a little higher up the sides for this narrow portrait frame, especially from 48% to 65% down. Place the pair of tiny distant swallows to the right about 55% down. Generous bright light blue sky with clear blank area occupying the entire central UPPER 55% for future overlay. Do not add any overlaid text or symbols. No border. Tall vertical format.
```
