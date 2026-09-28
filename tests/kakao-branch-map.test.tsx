// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { KakaoBranchMap, type BranchMapItem } from "@/components/kakao-branch-map";

afterEach(() => {
  cleanup();
});

const MOCK_BRANCHES: BranchMapItem[] = [
  {
    id: "b-gangnam",
    name: "강남점",
    address: "서울 강남구 테헤란로 1",
    phone: "02-1234-5678",
    latitude: 37.497952,
    longitude: 127.027619,
    roomCount: 2,
  },
  {
    id: "b-jamsil",
    name: "잠실점",
    address: "서울 송파구 올림픽로 300",
    phone: "02-2345-6789",
    latitude: 37.513261,
    longitude: 127.100134,
    roomCount: 2,
  },
  {
    id: "b-hongdae",
    name: "홍대점",
    address: "서울 마포구 양화로 160",
    phone: "02-3456-7890",
    latitude: 37.556826,
    longitude: 126.923788,
    roomCount: 2,
  },
];

describe("KakaoBranchMap", () => {
  it("renders map container with all Korean branch markers", () => {
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
      />,
    );

    expect(screen.getByTestId("kakao-branch-map")).toBeDefined();
    const title = screen.getByText("지도로 지점 찾기");
    expect(title).toBeDefined();
    // word-level wrap only — the last char must not split off (issue #55)
    expect(title.className).toContain("break-keep");

    // Check all Korean branch names are rendered inside branch pins
    const gangnamPin = screen.getByTestId("branch-pin-b-gangnam");
    expect(within(gangnamPin).getByText("강남점")).toBeDefined();

    const jamsilPin = screen.getByTestId("branch-pin-b-jamsil");
    expect(within(jamsilPin).getByText("잠실점")).toBeDefined();

    const hongdaePin = screen.getByTestId("branch-pin-b-hongdae");
    expect(within(hongdaePin).getByText("홍대점")).toBeDefined();
  });

  it("marks the selected branch as active and shows its details", () => {
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
      />,
    );

    const gangnamPin = screen.getByTestId("branch-pin-b-gangnam");
    expect(gangnamPin.getAttribute("aria-current")).toBe("true");

    // Address and details of selected branch should be visible
    expect(screen.getByText("서울 강남구 테헤란로 1")).toBeDefined();
    expect(screen.getByText("선택된 지점: 강남점")).toBeDefined();
  });

  it("selectedBranchId={null} shows no selected branch (all-branches view)", () => {
    render(
      <KakaoBranchMap branches={MOCK_BRANCHES} selectedBranchId={null} />,
    );
    expect(screen.queryByText(/선택된 지점:/)).toBeNull();
    for (const b of MOCK_BRANCHES) {
      expect(
        screen.getByTestId(`branch-pin-${b.id}`).getAttribute("aria-current"),
      ).not.toBe("true");
    }
  });

  it("header buttons don't break vertically on narrow screens (issue #48)", () => {
    render(<KakaoBranchMap branches={MOCK_BRANCHES} />);
    for (const name of ["전체지점", "지도 접기"]) {
      const btn = screen.getByRole("button", { name });
      // whitespace-nowrap keeps multi-word labels on one line —
      // without it Korean labels collapse one char per line at ~390px
      expect(btn.className).toContain("whitespace-nowrap");
    }
  });

  it("calls onSelectBranch when another branch marker is clicked", () => {
    const handleSelect = vi.fn();
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        onSelectBranch={handleSelect}
      />,
    );

    const jamsilPin = screen.getByTestId("branch-pin-b-jamsil");
    fireEvent.click(jamsilPin);

    expect(handleSelect).toHaveBeenCalledWith("b-jamsil");
  });

  it("calls onSelectBranch when a branch quick selector button is clicked", () => {
    const handleSelect = vi.fn();
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        onSelectBranch={handleSelect}
      />,
    );

    const hongdaeBtn = screen.getByTestId("map-select-b-hongdae");
    fireEvent.click(hongdaeBtn);

    expect(handleSelect).toHaveBeenCalledWith("b-hongdae");
  });

  it("toggles collapse and retain map container in DOM", () => {
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
      />,
    );

    const toggleBtn = screen.getByRole("button", { name: /지도 접기|지도 펼치기/ });
    expect(toggleBtn).toBeDefined();

    // Collapse
    fireEvent.click(toggleBtn);
    expect(screen.getByRole("button", { name: "지도 펼치기" })).toBeDefined();

    // Expand
    fireEvent.click(toggleBtn);
    expect(screen.getByRole("button", { name: "지도 접기" })).toBeDefined();
  });

  it("converts legacy English branch names to Korean automatically", () => {
    const legacyBranches: BranchMapItem[] = [
      {
        id: "b-legacy",
        name: "spacebook-seed-gangnam",
        address: "서울 강남구 테헤란로 1",
        roomCount: 2,
      },
    ];

    render(
      <KakaoBranchMap
        branches={legacyBranches}
        selectedBranchId="b-legacy"
      />,
    );

    const legacyPin = screen.getByTestId("branch-pin-b-legacy");
    expect(within(legacyPin).getByText("강남점")).toBeDefined();
  });

  it("safely escapes potential XSS in branch names without evaluating innerHTML", () => {
    const xssBranches: BranchMapItem[] = [
      {
        id: "b-xss",
        name: "<script>alert('xss')</script>보안지점",
        address: "서울 강남구 테헤란로 1",
        roomCount: 1,
      },
    ];

    render(
      <KakaoBranchMap
        branches={xssBranches}
        selectedBranchId="b-xss"
      />,
    );

    // Should render text safely and not inject script tag
    expect(screen.queryByRole("script")).toBeNull();
    const pin = screen.getByTestId("branch-pin-b-xss");
    expect(pin.textContent).toContain("<script>alert('xss')</script>보안지점");
  });

  it("initializes Kakao Map and CustomOverlays and handles relayout on re-expand", () => {
    const mapMock = {
      setCenter: vi.fn(),
      panTo: vi.fn(),
      setLevel: vi.fn(),
      relayout: vi.fn(),
      setBounds: vi.fn(),
    };
    const MapConstructor = vi.fn(function (this: unknown) {
      return mapMock;
    });
    function LatLngConstructor(
      this: { getLat: () => number; getLng: () => number },
      lat: number,
      lng: number,
    ) {
      this.getLat = () => lat;
      this.getLng = () => lng;
    }
    const overlayMock = { setMap: vi.fn() };
    const CustomOverlayConstructor = vi.fn(function (this: unknown) {
      return overlayMock;
    });
    const boundsMock = { extend: vi.fn() };
    const LatLngBoundsConstructor = vi.fn(function (this: unknown) {
      return boundsMock;
    });

    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];

    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: LatLngConstructor as unknown as KakaoMaps["LatLng"],
        LatLngBounds: LatLngBoundsConstructor as unknown as KakaoMaps["LatLngBounds"],
        Map: MapConstructor as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: CustomOverlayConstructor as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        kakaoJsKey="test-key"
      />,
    );

    expect(MapConstructor).toHaveBeenCalled();
    expect(CustomOverlayConstructor).toHaveBeenCalledTimes(MOCK_BRANCHES.length);
    // 모든 지점 마커가 뷰포트 안에 들어오도록 bounds를 맞춰야 한다
    expect(boundsMock.extend).toHaveBeenCalledTimes(MOCK_BRANCHES.length);
    expect(mapMock.setBounds).toHaveBeenCalledWith(boundsMock, 64, 48, 64, 48);

    // Toggle collapse then expand to verify relayout is called
    const toggleBtn = screen.getByRole("button", { name: "지도 접기" });
    fireEvent.click(toggleBtn); // collapsed
    fireEvent.click(toggleBtn); // expanded again

    expect(mapMock.relayout).toHaveBeenCalled();
    // 다시 펼칠 때도 전체 지점이 보이도록 bounds를 재적용해야 한다
    expect(mapMock.setBounds).toHaveBeenCalledTimes(2);

    delete window.kakao;
  });

  it("전체지점 button refits all markers; 전체보기 toggle is gone", () => {
    const mapMock = {
      setCenter: vi.fn(),
      panTo: vi.fn(),
      setLevel: vi.fn(),
      relayout: vi.fn(),
      setBounds: vi.fn(),
    };
    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];
    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: vi.fn(function (
          this: { getLat: () => number; getLng: () => number },
          lat: number,
          lng: number,
        ) {
          this.getLat = () => lat;
          this.getLng = () => lng;
        }) as unknown as KakaoMaps["LatLng"],
        LatLngBounds: vi.fn(function (this: unknown) {
          return { extend: vi.fn() };
        }) as unknown as KakaoMaps["LatLngBounds"],
        Map: vi.fn(function (this: unknown) {
          return mapMock;
        }) as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: vi.fn(function (this: unknown) {
          return { setMap: vi.fn() };
        }) as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        kakaoJsKey="test-key"
      />,
    );

    // height-expansion toggle is removed
    expect(
      screen.queryByRole("button", { name: /전체보기|축소/ }),
    ).toBeNull();

    // init fit once; the button refits after the user panned/selected
    expect(mapMock.setBounds).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "전체지점" }));
    expect(mapMock.setBounds).toHaveBeenCalledTimes(2);

    delete window.kakao;
  });

  it("fits the map viewport to all branch coordinates so no marker is off-screen", () => {
    const setBounds = vi.fn();
    const extendedLatLngs: { lat: number; lng: number }[] = [];
    const boundsMock = {
      extend: vi.fn((latlng: { getLat: () => number; getLng: () => number }) => {
        extendedLatLngs.push({ lat: latlng.getLat(), lng: latlng.getLng() });
      }),
    };

    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];

    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: function (
          this: { getLat: () => number; getLng: () => number },
          lat: number,
          lng: number,
        ) {
          this.getLat = () => lat;
          this.getLng = () => lng;
        } as unknown as KakaoMaps["LatLng"],
        LatLngBounds: vi.fn(function (this: unknown) {
          return boundsMock;
        }) as unknown as KakaoMaps["LatLngBounds"],
        Map: vi.fn(function (this: unknown) {
          return {
            setCenter: vi.fn(),
            panTo: vi.fn(),
            setLevel: vi.fn(),
            relayout: vi.fn(),
            setBounds,
          };
        }) as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: vi.fn(function (this: unknown) {
          return { setMap: vi.fn() };
        }) as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        kakaoJsKey="test-key"
      />,
    );

    expect(setBounds).toHaveBeenCalledWith(boundsMock, 64, 48, 64, 48);
    expect(extendedLatLngs).toEqual(
      expect.arrayContaining(
        MOCK_BRANCHES.map((b) =>
          expect.objectContaining({ lat: b.latitude, lng: b.longitude }),
        ),
      ),
    );

    delete window.kakao;
  });

  it("offsets markers for branches that resolve to identical fallback coordinates", () => {
    const positions: { lat: number; lng: number }[] = [];
    const CustomOverlayConstructor = vi.fn(function (
      this: unknown,
      options: { position: { getLat: () => number; getLng: () => number } },
    ) {
      positions.push({
        lat: options.position.getLat(),
        lng: options.position.getLng(),
      });
      return { setMap: vi.fn() };
    });

    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];

    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: function (
          this: { getLat: () => number; getLng: () => number },
          lat: number,
          lng: number,
        ) {
          this.getLat = () => lat;
          this.getLng = () => lng;
        } as unknown as KakaoMaps["LatLng"],
        LatLngBounds: vi.fn(function (this: unknown) {
          return { extend: vi.fn() };
        }) as unknown as KakaoMaps["LatLngBounds"],
        Map: vi.fn(function (this: unknown) {
          return {
            setCenter: vi.fn(),
            panTo: vi.fn(),
            setLevel: vi.fn(),
            setBounds: vi.fn(),
            relayout: vi.fn(),
          };
        }) as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: CustomOverlayConstructor as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    // No coordinates, names/addresses matching no preset → both fall back to Seoul center
    render(
      <KakaoBranchMap
        branches={[
          { id: "b-unknown-a", name: "미지정지점A" },
          { id: "b-unknown-b", name: "미지정지점B" },
        ]}
        kakaoJsKey="test-key"
      />,
    );

    expect(positions).toHaveLength(2);
    expect(positions[0]).not.toEqual(positions[1]);

    delete window.kakao;
  });

  it("spreads markers for close-but-distinct branches — 강남/역삼 overlap (issue #55)", () => {
    const positions: { lat: number; lng: number }[] = [];
    const CustomOverlayConstructor = vi.fn(function (
      this: unknown,
      options: { position: { getLat: () => number; getLng: () => number } },
    ) {
      positions.push({
        lat: options.position.getLat(),
        lng: options.position.getLng(),
      });
      return { setMap: vi.fn() };
    });

    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];

    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: function (
          this: { getLat: () => number; getLng: () => number },
          lat: number,
          lng: number,
        ) {
          this.getLat = () => lat;
          this.getLng = () => lng;
        } as unknown as KakaoMaps["LatLng"],
        LatLngBounds: vi.fn(function (this: unknown) {
          return { extend: vi.fn() };
        }) as unknown as KakaoMaps["LatLngBounds"],
        Map: vi.fn(function (this: unknown) {
          return {
            setCenter: vi.fn(),
            panTo: vi.fn(),
            setLevel: vi.fn(),
            setBounds: vi.fn(),
            relayout: vi.fn(),
          };
        }) as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: CustomOverlayConstructor as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    // ~1.1km apart — the pill overlays overlapped at the fit-all zoom
    render(
      <KakaoBranchMap
        branches={[
          { id: "b-gangnam", name: "강남점", latitude: 37.4979, longitude: 127.0276 },
          { id: "b-yeoksam", name: "역삼점", latitude: 37.5006, longitude: 127.0364 },
        ]}
        kakaoJsKey="test-key"
      />,
    );

    expect(positions).toHaveLength(2);
    const km =
      Math.hypot(
        (positions[0].lat - positions[1].lat) * 111,
        (positions[0].lng - positions[1].lng) * 88,
      );
    expect(km).toBeGreaterThan(1.2);

    delete window.kakao;
  });

  it("keeps the fallback view when the SDK script loads but window.kakao.maps is unavailable", () => {
    render(
      <KakaoBranchMap
        branches={MOCK_BRANCHES}
        selectedBranchId="b-gangnam"
        kakaoJsKey="bad-key"
      />,
    );

    const script = document.getElementById("kakao-maps-sdk");
    expect(script).not.toBeNull();
    script!.dispatchEvent(new Event("load"));

    // SDK unusable → interactive fallback pins must remain visible
    expect(screen.getByTestId("branch-pin-b-gangnam")).toBeDefined();
    expect(screen.getByTestId("branch-pin-b-jamsil")).toBeDefined();

    script!.remove();
  });

  it("handles empty branches array gracefully without crashing", () => {
    const { container } = render(
      <KakaoBranchMap branches={[]} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("creates CustomOverlay content with accessible button and safe textContent", () => {
    let capturedOverlayContent: HTMLElement | null = null;
    const CustomOverlayConstructor = vi.fn(function (
      this: unknown,
      options: { content: HTMLElement },
    ) {
      capturedOverlayContent = options.content;
      return { setMap: vi.fn() };
    });

    const MapConstructor = vi.fn(function (this: unknown) {
      return {
        setCenter: vi.fn(),
        panTo: vi.fn(),
        setLevel: vi.fn(),
        relayout: vi.fn(),
      };
    });

    const LatLngConstructor = vi.fn(function (this: unknown) {
      return {
        getLat: () => 37.5,
        getLng: () => 127.0,
      };
    });

    type KakaoMaps = NonNullable<Window["kakao"]>["maps"];

    window.kakao = {
      maps: {
        load: (cb: () => void) => cb(),
        LatLng: LatLngConstructor as unknown as KakaoMaps["LatLng"],
        LatLngBounds: vi.fn(function (this: unknown) {
          return { extend: vi.fn() };
        }) as unknown as KakaoMaps["LatLngBounds"],
        Map: MapConstructor as unknown as KakaoMaps["Map"],
        Marker: vi.fn() as unknown as KakaoMaps["Marker"],
        CustomOverlay: CustomOverlayConstructor as unknown as KakaoMaps["CustomOverlay"],
        event: { addListener: vi.fn() },
      },
    };

    render(
      <KakaoBranchMap
        branches={[
          {
            id: "b-xss-overlay",
            name: "<b>안전검증</b>점",
            latitude: 37.5,
            longitude: 127.0,
          },
        ]}
        kakaoJsKey="test-key"
      />,
    );

    expect(capturedOverlayContent).not.toBeNull();
    expect((capturedOverlayContent as unknown as HTMLElement).tagName).toBe("BUTTON");
    // textContent should contain raw string, not parsed as HTML
    expect((capturedOverlayContent as unknown as HTMLElement).textContent).toBe("<b>안전검증</b>점");
    expect((capturedOverlayContent as unknown as HTMLElement).getAttribute("aria-label")).toContain("<b>안전검증</b>점");

    delete window.kakao;
  });
});
