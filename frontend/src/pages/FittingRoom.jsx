import { useEffect, useState, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Box,
  Camera,
  Check,
  ShoppingBag,
  SlidersHorizontal,
  Scan,
  Layers,
  Cpu,
  Sparkles,
  X,
  Terminal,
} from "lucide-react";
import { api } from "../lib/api";
import { TRYON_SWATCHES } from "../data/mockData";
import { computeFitMetrics, resolveGarmentArchetype } from "../lib/tryOnEngine";
import { useCart } from "../context/CartContext";
import { useTryOn } from "../context/TryOnContext";
import { ThreeDTryOnStage } from "../components/ThreeDTryOnStage";
import { TryOnStudioCore } from "../components/TryOnStudioCore";
import { Button } from "../components/ui/button";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const SKIN_DOTS = [
  { id: "Studio Slate", color: "#8D93A1" },
  { id: "Porcelain", color: "#E6C8B5" },
  { id: "Olive", color: "#C29370" },
  { id: "Umber", color: "#7A5038" },
];

const PICKER_TABS = [
  { id: "all", label: "All" },
  { id: "tops", label: "Tops & Sweaters" },
  { id: "bottoms", label: "Pants & Shorts" },
  { id: "intimates", label: "Intimates & Lingerie" },
  { id: "active", label: "Activewear" },
];

function isBottomGarment(product) {
  if (!product) return false;
  const arch = resolveGarmentArchetype(product);
  return arch === "pants" || arch === "active-leggings" || arch === "shorts" || arch === "mens-underwear";
}

export default function FittingRoom() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const {
    selectProduct: syncTryOnProduct,
    selectedColor,
    setSelectedColor,
    selectedSize,
    setSelectedSize,
    showPoseOverlay,
    setShowPoseOverlay,
    vtonBackend,
    setVtonBackend,
  } = useTryOn();

  const [products, setProducts] = useState([]);
  const [mode, setMode] = useState("3d"); // "3d" | "vton"

  // 3D Studio Outfit Layering state
  const [gender, setGender] = useState("Women");
  const [avatarSize, setAvatarSize] = useState("M");
  const [skinTone, setSkinTone] = useState("Studio Slate");
  const [showMorphs, setShowMorphs] = useState(false);
  const [bodyMorph, setBodyMorph] = useState({ height: 1, chest: 1, waist: 1, hips: 1 });
  const [topProduct, setTopProduct] = useState(null);
  const [bottomProduct, setBottomProduct] = useState(null);
  const [pickerTab, setPickerTab] = useState("all");
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    api.get("/products").then((r) => {
      const list = r.data || [];
      setProducts(list);

      const paramId = params.get("product");
      const found = list.find((p) => p.id === paramId);
      if (found) {
        setGender(found.gender === "Men" ? "Men" : "Women");
        setSelectedColor(found.color_palette || "Obsidian Black");
        syncTryOnProduct(found);
        if (isBottomGarment(found)) {
          setBottomProduct(found);
          const defaultTop = list.find(
            (p) => p.gender === found.gender && !isBottomGarment(p)
          );
          if (defaultTop) setTopProduct(defaultTop);
        } else {
          setTopProduct(found);
          const defaultBottom = list.find(
            (p) => p.gender === found.gender && isBottomGarment(p)
          );
          if (defaultBottom) setBottomProduct(defaultBottom);
        }
      } else {
        const wTop = list.find((p) => p.id === "womens-bamboo-draped-tee") || list[0];
        const wBot = list.find((p) => p.id === "womens-bamboo-wide-leg-pants");
        if (wTop) {
          setTopProduct(wTop);
          setSelectedColor(wTop.color_palette || "Raw Ecru");
          syncTryOnProduct(wTop);
        }
        if (wBot) setBottomProduct(wBot);
      }
    });
  }, [params, syncTryOnProduct, setSelectedColor]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.gender !== gender && p.gender !== "Unisex") return false;
      if (pickerTab === "tops")
        return p.category === "T-Shirts & Tops" || p.category === "Sweaters & Knitwear";
      if (pickerTab === "bottoms") return p.category === "Pants & Shorts";
      if (pickerTab === "intimates") return p.category === "Underwear & Lingerie";
      if (pickerTab === "active") return p.category === "Activewear & Workout";
      return true;
    });
  }, [products, gender, pickerTab]);

  const handleEquip = (product) => {
    setSelectedColor(product.color_palette || selectedColor);
    syncTryOnProduct(product);
    if (isBottomGarment(product)) {
      setBottomProduct(product);
      toast.success(`Equipped bottom: ${product.name}`);
    } else {
      setTopProduct(product);
      // Clear bottom automatically for full-body lingerie slips/bodysuits so layers don't collide
      const arch = resolveGarmentArchetype(product);
      if (arch === "lingerie-bodysuit" || arch === "lingerie-slip" || arch === "lingerie-strappy-set") {
        setBottomProduct(null);
      }
      toast.success(`Equipped top: ${product.name}`);
    }
  };

  const handleGenderSwitch = (g) => {
    setGender(g);
    const gTop = products.find((p) => p.gender === g && !isBottomGarment(p));
    const gBot = products.find((p) => p.gender === g && isBottomGarment(p));
    if (gTop) {
      setTopProduct(gTop);
      setSelectedColor(gTop.color_palette || "Obsidian Black");
      syncTryOnProduct(gTop);
    }
    setBottomProduct(gBot || null);
  };

  const handleAddOutfit = (goCheckout = false) => {
    let added = 0;
    if (topProduct) {
      addItem(topProduct, selectedSize, selectedColor, 1);
      added++;
    }
    if (bottomProduct) {
      addItem(bottomProduct, selectedSize, bottomProduct.color_palette || selectedColor, 1);
      added++;
    }
    if (added === 0) {
      toast.error("Select at least one garment to add.");
      return;
    }
    toast.success(`Added ${added} item${added > 1 ? "s" : ""} (${selectedSize}) to cart`);
    if (goCheckout) navigate("/checkout");
  };

  const activeSpecProduct = topProduct || bottomProduct;
  const { fitBadge } = computeFitMetrics(selectedSize, avatarSize);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8 lg:px-12" data-testid="fitting-room-page">
      {/* HEADER */}
      <div className="flex flex-col gap-4 border-b border-[#1E2330] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-mono text-[color:var(--thermo)]">
            // 3D Garment Rendering &amp; VTON Pipeline
          </span>
          <h1 className="mt-2 flex items-center gap-3 font-display text-3xl font-extrabold uppercase tracking-tighter sm:text-5xl">
            3D Virtual Try-On Studio
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Inspect every Bamboo &amp; Hemp silhouette in real-time <strong>360° WebGL 3D</strong> with live body morphing, top/bottom outfit layering, PBR fabric textures, and Fit Tension Heatmaps — or switch to our <strong>4-Stage Photo VTON Pipeline</strong> to try clothes on your own photo.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setMode("3d")}
            data-testid="studio-tab-3d"
            className="flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-bold uppercase tracking-wider"
            style={{
              backgroundColor: mode === "3d" ? "#A8C7FA" : "#0F1117",
              borderColor: mode === "3d" ? "#A8C7FA" : "#1E2330",
              color: mode === "3d" ? "#0F172A" : "#CBD5E1",
            }}
          >
            <Box className="h-4 w-4" /> 3D Garment Renderer (360°)
          </button>
          <button
            onClick={() => setMode("vton")}
            data-testid="studio-tab-vton"
            className="flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-bold uppercase tracking-wider"
            style={{
              backgroundColor: mode === "vton" ? "#A8C7FA" : "#0F1117",
              borderColor: mode === "vton" ? "#A8C7FA" : "#1E2330",
              color: mode === "vton" ? "#0F172A" : "#CBD5E1",
            }}
          >
            <Camera className="h-4 w-4" /> Photo VTON (Try on you)
          </button>
        </div>
      </div>

      {/* ==================== MODE 1: REAL 360° WEBGL 3D RENDERING ==================== */}
      {mode === "3d" ? (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left 7 cols: Live Three.js 3D Stage */}
          <div className="lg:col-span-7">
            <div className="sticky top-24 space-y-3">
              <ThreeDTryOnStage
                gender={gender}
                avatarSize={avatarSize}
                garmentSize={selectedSize}
                bodyMorph={bodyMorph}
                skinTone={skinTone}
                topProduct={topProduct}
                bottomProduct={bottomProduct}
                colorName={selectedColor}
              />
              {/* Active Outfit Layer Chips */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1E2330] bg-[#0F1117] px-4 py-3 text-xs">
                <span className="font-mono text-[10px] uppercase tracking-mono text-slate-500">
                  Active 3D Layers:
                </span>
                {topProduct ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#A8C7FA]/15 px-3 py-1 text-[11px] font-medium text-[#A8C7FA]">
                    Top: {topProduct.name}
                    <button onClick={() => setTopProduct(null)} className="hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">No top</span>
                )}
                {bottomProduct ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00F2FE]/15 px-3 py-1 text-[11px] font-medium text-[#00F2FE]">
                    Bottom: {bottomProduct.name}
                    <button onClick={() => setBottomProduct(null)} className="hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">No bottom</span>
                )}
              </div>
            </div>
          </div>

          {/* Right 5 cols: Garment Layering, Avatar Body Morph & Fabric Controls */}
          <div className="space-y-5 lg:col-span-5">
            {/* 1. Outfit Layering Picker */}
            <section className="rounded-2xl border border-[#1E2330] bg-[#0F1117] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-xs font-bold uppercase tracking-mono text-slate-200">
                  1 · Layer 3D Garments
                </h2>
                <div className="flex gap-1">
                  {["Women", "Men"].map((g) => (
                    <button
                      key={g}
                      onClick={() => handleGenderSwitch(g)}
                      data-testid={`3d-gender-${g.toLowerCase()}`}
                      className={`rounded-md px-2.5 py-1 font-mono text-[10px] uppercase ${
                        gender === g
                          ? "bg-[#A8C7FA] font-bold text-[#0F172A]"
                          : "bg-[#07080C] text-slate-400 hover:text-white"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                {PICKER_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPickerTab(t.id)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                      pickerTab === t.id
                        ? "bg-white/15 text-white"
                        : "bg-[#07080C] text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 grid max-h-60 grid-cols-2 gap-2 overflow-y-auto pr-1">
                {filteredProducts.map((p) => {
                  const active = topProduct?.id === p.id || bottomProduct?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => handleEquip(p)}
                      data-testid={`3d-garment-${p.id}`}
                      className={`flex items-center gap-2 overflow-hidden rounded-lg border p-2 text-left transition ${
                        active
                          ? "border-[#A8C7FA] bg-[#141926]"
                          : "border-[#1E2330] bg-[#07080C] hover:border-[#2A3245]"
                      }`}
                    >
                      <img
                        src={p.images?.[0]}
                        alt={p.name}
                        className="h-12 w-10 shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-slate-100">{p.name}</p>
                        <p className="font-mono text-[9px] uppercase text-slate-400">
                          {isBottomGarment(p) ? "Bottom" : "Top"} · ${p.price.toFixed(0)}
                        </p>
                      </div>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#A8C7FA]" />}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. 3D Avatar Body & Fit Controls */}
            <section className="rounded-2xl border border-[#1E2330] bg-[#0F1117] p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-xs font-bold uppercase tracking-mono text-slate-200">
                  2 · 3D Avatar &amp; Fit
                </h2>
                <button
                  onClick={() => setShowMorphs((v) => !v)}
                  className="flex items-center gap-1 text-[10px] font-semibold text-[#A8C7FA] hover:underline"
                >
                  <SlidersHorizontal className="h-3 w-3" /> {showMorphs ? "Hide" : "Morph Body"}
                </button>
              </div>

              <div className="mt-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-slate-400">Body Size</span>
                  <div className="flex gap-1">
                    {SIZES.map((s) => (
                      <button
                        key={s}
                        onClick={() => setAvatarSize(s)}
                        className={`h-7 min-w-7 rounded px-1.5 font-mono text-[10px] font-bold ${
                          avatarSize === s
                            ? "bg-white text-[#07080C]"
                            : "bg-[#07080C] text-slate-400 hover:text-white"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-slate-400">
                    Garment Size <em className="ml-1 not-italic text-[#00F2FE]">({fitBadge})</em>
                  </span>
                  <div className="flex gap-1">
                    {SIZES.map((s) => (
                      <button
                        key={s}
                        onClick={() => setSelectedSize(s)}
                        data-testid={`3d-garment-size-${s}`}
                        className={`h-7 min-w-7 rounded px-1.5 font-mono text-[10px] font-bold ${
                          selectedSize === s
                            ? "bg-[#A8C7FA] text-[#0F172A]"
                            : "bg-[#07080C] text-slate-400 hover:text-white"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-slate-400">Avatar Finish</span>
                  <div className="flex gap-2">
                    {SKIN_DOTS.map((t) => (
                      <button
                        key={t.id}
                        title={t.id}
                        onClick={() => setSkinTone(t.id)}
                        className={`h-5 w-5 rounded-full border ${
                          skinTone === t.id ? "scale-110 border-[#A8C7FA] ring-2 ring-[#A8C7FA]/50" : "border-white/25"
                        }`}
                        style={{ backgroundColor: t.color }}
                      />
                    ))}
                  </div>
                </div>

                {showMorphs && (
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#1E2330] bg-[#07080C] p-3 text-[10px] text-slate-400">
                    {[
                      ["height", "Height", 0.9, 1.12],
                      ["chest", "Chest", 0.86, 1.22],
                      ["waist", "Waist", 0.84, 1.24],
                      ["hips", "Hips", 0.86, 1.22],
                    ].map(([key, label, min, max]) => (
                      <label key={key} className="space-y-1">
                        <div className="flex justify-between">
                          <span>{label}</span>
                          <span>{Math.round(bodyMorph[key] * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step="0.01"
                          value={bodyMorph[key]}
                          onChange={(e) =>
                            setBodyMorph((m) => ({ ...m, [key]: Number(e.target.value) }))
                          }
                          className="w-full accent-[#A8C7FA]"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 3. Fabric Color Swatches & Specs */}
            <section className="rounded-2xl border border-[#1E2330] bg-[#0F1117] p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-xs font-bold uppercase tracking-mono text-slate-200">
                  3 · Fabric Dye &amp; Specs
                </h2>
                <span className="font-mono text-[10px] text-[#A8C7FA]">{selectedColor}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {TRYON_SWATCHES.map((sw) => (
                  <button
                    key={sw.name}
                    onClick={() => setSelectedColor(sw.name)}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] transition ${
                      selectedColor === sw.name
                        ? "border-[#A8C7FA] bg-[#141926] text-white"
                        : "border-[#1E2330] bg-[#07080C] text-slate-400 hover:border-[#2A3245]"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/25"
                      style={{ backgroundColor: sw.base }}
                    />
                    {sw.name.split(" ")[1] || sw.name}
                  </button>
                ))}
              </div>
              {activeSpecProduct && (
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-[#1E2330] bg-[#07080C] p-3 text-center font-mono text-[10px]">
                  <div>
                    <div className="text-slate-500">Weight</div>
                    <div className="font-bold text-slate-200">
                      {activeSpecProduct.tech_pack?.fiber_density || "220 GSM"}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Season</div>
                    <div className="font-bold text-slate-200">{activeSpecProduct.season}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Eco Score</div>
                    <div className="font-bold text-emerald-400">
                      {activeSpecProduct.eco_rating}%
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* 4. Add Outfit to Cart */}
            <div className="flex gap-3">
              <Button
                onClick={() => handleAddOutfit(false)}
                data-testid="3d-add-outfit-btn"
                className="flex-1 rounded-full bg-[#00F2FE] py-6 font-mono text-xs font-bold uppercase tracking-mono text-[#07080C] hover:opacity-90"
              >
                <ShoppingBag className="mr-2 h-4 w-4" /> Add 3D Outfit to Cart
              </Button>
              <Button
                variant="outline"
                onClick={() => handleAddOutfit(true)}
                className="rounded-full border-[#2A3245] py-6 font-mono text-xs uppercase tracking-mono text-slate-200 hover:border-[#A8C7FA]"
              >
                Checkout
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== MODE 2: 4-STAGE PHOTO VTON PIPELINE ==================== */
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <TryOnStudioCore embedded />
          </div>

          <div className="space-y-5 lg:col-span-6">
            <div className="rounded-2xl border border-[#1E2330] bg-[#0F1117] p-6">
              <span className="font-mono text-[10px] uppercase tracking-mono text-[#00F2FE]">
                // Image-Based Virtual Try-On Architecture
              </span>
              <h2 className="mt-2 font-display text-2xl font-extrabold uppercase tracking-tight text-white">
                4-Stage VTON Pipeline
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Built following the standard open-source VTON architecture powering{" "}
                <strong>OpenTryOn</strong>, <strong>IDM-VTON</strong>, and{" "}
                <strong>FASHN VTON v1.5</strong>.
              </p>

              <div className="mt-5 space-y-3">
                {/* Stage 1 */}
                <div className="rounded-xl border border-[#1E2330] bg-[#07080C] p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-bold uppercase text-white">
                      <Scan className="h-4 w-4 text-[#00F2FE]" /> 1. Human Pose &amp; Segmentation
                    </span>
                    <button
                      onClick={() => setShowPoseOverlay((v) => !v)}
                      data-testid="vton-stage1-toggle"
                      className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase transition ${
                        showPoseOverlay
                          ? "bg-[#00F2FE] text-[#07080C]"
                          : "border border-[#2A3245] text-slate-300"
                      }`}
                    >
                      {showPoseOverlay ? "Keypoints On" : "Show Keypoints"}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Detects neck, shoulder, chest, waist, hip, knee, and ankle landmarks to isolate the clothing zone (compatible with OpenPose / DensePose / MediaPipe backends).
                  </p>
                </div>

                {/* Stage 2 */}
                <div className="rounded-xl border border-[#1E2330] bg-[#07080C] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-white">
                    <Layers className="h-4 w-4 text-[#A8C7FA]" /> 2. Garment Standardization
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Maps each Telluric-Gaia product archetype (crew tee, ribbed sweater, trousers, shorts, bodysuit, satin slip) with front-facing proportions, weave texture, and {activeSpecProduct?.tech_pack?.fiber_density || "220 GSM"} fabric specs.
                  </p>
                </div>

                {/* Stage 3 */}
                <div className="rounded-xl border border-[#1E2330] bg-[#07080C] p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-bold uppercase text-white">
                      <Cpu className="h-4 w-4 text-emerald-400" /> 3. Warping &amp; Diffusion Engine
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {[
                      ["browser", "Browser VTON"],
                      ["opentryon", "OpenTryOn API"],
                      ["gemini", "Gemini AI HD"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setVtonBackend(id)}
                        className={`rounded-lg border px-2 py-2 text-[10px] font-bold uppercase transition ${
                          vtonBackend === id
                            ? "border-[#A8C7FA] bg-[#A8C7FA]/15 text-[#A8C7FA]"
                            : "border-[#1E2330] bg-[#0F1117] text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Use <strong>Browser VTON</strong> instantly with zero setup, connect a self-hosted <strong>tryonlabs/opentryon</strong> / <strong>ComfyUI-IDM-VTON</strong> / <strong>FASHN</strong> endpoint via the gear icon, or run <strong>Gemini AI HD</strong>.
                  </p>
                </div>

                {/* Stage 4 */}
                <div className="rounded-xl border border-[#1E2330] bg-[#07080C] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-white">
                    <Sparkles className="h-4 w-4 text-purple-400" /> 4. Compositing &amp; Export
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Blends the fitted garment cleanly while preserving face, pose, hands, and studio lighting, with Before/After compare and one-click PNG export.
                  </p>
                </div>
              </div>

              {/* Optional Local Self-Hosted OpenTryOn Guide */}
              <div className="mt-4">
                <button
                  onClick={() => setShowSetup((v) => !v)}
                  className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-mono text-[#A8C7FA] hover:underline"
                >
                  <Terminal className="h-3.5 w-3.5" />
                  {showSetup ? "Hide OpenTryOn Self-Host Commands" : "View Self-Hosted OpenTryOn Setup"}
                </button>
                {showSetup && (
                  <pre className="mt-2 overflow-x-auto rounded-xl border border-[#1E2330] bg-[#07080C] p-3 font-mono text-[10px] leading-relaxed text-emerald-300">
{`git clone https://github.com/tryonlabs/opentryon.git
cd opentryon
conda env create -f environment.yml
conda activate opentryon
pip install -e .
opentryon --help`}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
