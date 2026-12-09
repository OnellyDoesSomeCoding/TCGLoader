import type { LiveList, LiveMap, LiveObject } from "@liveblocks/client";
import type { CardKit, MadeCardRecord } from "@/components/board/cardMaker/design";
import type { Card, Finish, Layer, PackCard, PackLayer, Point, XYWH } from "@/components/board/types";

declare global {
  interface Liveblocks {
    Presence: {
      cursor: Point | null;
      selection: string[];
      // The stroke someone is drawing right now, before it becomes a layer.
      pencilDraft: number[][] | null;
      pencilColor: string;
      pencilWidth: number;
    };
    Storage: {
      layers: LiveMap<string, LiveObject<Layer>>;
      // Paint order, back to front.
      layerIds: LiveList<string>;
      // Cards in each pile, keyed by the pile layer's id. The last card is the top.
      // Optional because boards created before piles existed don't have them yet.
      piles?: LiveMap<string, LiveList<Card>>;
      // Cards in each person's hand, keyed by user id.
      hands?: LiveMap<string, LiveList<Card>>;
      // The cards each pack can give, keyed by the pack layer's id. Made when first needed.
      packs?: LiveMap<string, LiveList<PackCard>>;
      // The board's style for made cards (Cards → Create a card). Missing means the MeekTCG preset.
      cardKit?: CardKit;
      // How each card from the card maker was made, keyed by its image URL, so it can be copied as JSON.
      // Every copy of a card shares its URL. Made when the first card is.
      madeCards?: LiveMap<string, MadeCardRecord>;
    };
    RoomEvent:
      // Someone opened a pack: everyone plays the rip, and its cards fly out from the pack's center.
      | { type: "packOpened"; pack: PackLayer; cardIds: string[] }
      // Someone played a foil or holo card from their hand: everyone sees it shine as it lands.
      | { type: "cardPlayed"; id: string; finish: Finish; box: XYWH };
    UserMeta: {
      id: string;
      info: { name: string; color: string };
    };
  }
}

export {};
