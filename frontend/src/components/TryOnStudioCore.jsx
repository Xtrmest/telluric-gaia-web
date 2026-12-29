import { useEffect, useRef, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  Camera,
  ChevronDown,
  SlidersHorizontal,
  Columns2,
  Download,
  Sparkles,
  ShoppingBag,
  Settings,
  X,
  RotateCcw,
  Loader2,
  Trash2,
  Scan,
} from "lucide-react";
import { STUDIO_MODELS, TRYON_SWATCHES } from "../data/mockData";
import {
  renderTryOnCanvas,
  detectUserBodyLandmarks,
  computeFitMetrics,
  generateGeminiTryOn,
  generateCustomVtonTryOn,
  urlToDataUrl,
} from "../lib/tryOnEngine";
import { useTryOn } from "../context/TryOnContext";
import { useCart } from "../context/CartContext";

export const TryOnStudioCore = ({
  embedded = false,
  onClose,
  productOverride = null,
}) => {
  const {
    activeProduct: ctxProduct,
    selectedSize,
    setSelectedSize,
    selectedColor,
    setSelectedColor,
    selectedModelId,
    activeModel,
    selectModel,
    sourceMode,
    setSourceMode,
    userPhotoUrl,
    setUserPhoto,
    clearUserPhoto,
    userLandmarks,
    setUserLandmarks,
    adjustments,
    setAdjustments,
    resetAdjustments,
    vtonBackend,
    setVtonBackend,
    openTryOnEndpoint,
    openTryOnToken,
    saveOpenTryOnConfig,
    geminiApiKey,
    saveGeminiApiKey,
    showPoseOverlay,
    setShowPoseOverlay,
    aiImageUrl,
    setAiImageUrl,
    aiLoading,
    setAiLoading,
    showBefore,
    setShowBefore,
  } = useTryOn();

  const { addItem } = useCart();
  const product = productOverride || ctxProduct;

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [loadedImage, setLoadedImage] = useState(null);
  const [imageLoading, setImageLoading] = useState(true);
  const [shimmerKey, setShimmerKey] = useState(0);
  const [panelTab, setPanelTab] = useState(null); // null | "adjust" | "settings"
  const [cameraOpen, setCameraOpen] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [apiKeyDraft, setApiKeyDraft] = useState(geminiApiKey);
  const [endpointDraft, setEndpointDraft] = useState(openTryOnEndpoint);
  const [tokenDraft, setTokenDraft] = useState(openTryOnToken);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  const orderedModels = useMemo(() => {
    const isMen = product?.gender === "Men";
    const primary = STUDIO_MODELS.filter((m) => m.gender === (isMen ? "Men" : "Women"));
    const secondary = STUDIO_MODELS.filter((m) => m.gender !== (isMen ? "Men" : "Women"));
    return [...primary, ...secondary];
  }, [product?.gender]);

  useEffect(() => {
    const src = sourceMode === "user" && userPhotoUrl ? userPhotoUrl : activeModel.image;
    let cancelled = false;
    setImageLoading(true);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      setLoadedImage(img);
      if (sourceMode === "user") {
        setUserLandmarks(detectUserBodyLandmarks(img));
      }
      setImageLoading(false);
      setShimmerKey((k) => k + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      setImageLoading(false);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [sourceMode, userPhotoUrl, activeModel.image, setUserLandmarks]);

  useEffect(() => {
    if (!loadedImage) return;
    setShimmerKey((k) => k + 1);
  }, [product?.id, selectedSize, selectedColor]);

  useEffect(() => {
    if (!canvasRef.current || !loadedImage) return;
    const lm = sourceMode === "user" ? userLandmarks : activeModel.landmarks;
    renderTryOnCanvas(canvasRef.current, {
      image: loadedImage,
      landmarks: lm,
      product,
      selectedSize,
      modelSizeLabel: sourceMode === "user" ? "M" : activeModel.label,
      colorName: selectedColor,
      adjustments,
      showBefore,
      showPoseOverlay,
    });
  }, [
    loadedImage,
    sourceMode,
    userLandmarks,
    activeModel,
    product,
    selectedSize,
    selectedColor,
    adjustments,
    showBefore,
    showPoseOverlay,
  ]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCountdown(0);
  };

  useEffect(() => () => stopCamera(), []);

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Webcam not available — upload a photo instead.");
      fileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      toast.error("Camera access denied. You can upload a photo directly.");
    }
  };

  const capturePhoto = () => {
    setCountdown(3);
    let left = 3;
    const timer = setInterval(() => {
      left -= 1;
      setCountdown(left);
      if (left <= 0) {
        clearInterval(timer);
        if (!videoRef.current) return;
        const v = videoRef.current;
        const c = document.createElement("canvas");
        c.width = v.videoWidth || 640;
        c.height = v.videoHeight || 960;
        const ctx = c.getContext("2d");
        ctx.translate(c.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(v, 0, 0, c.width, c.height);
        setUserPhoto(c.toDataURL("image/jpeg", 0.92));
        stopCamera();
        toast.success("Photo captured! Fitting garment now.");
      }
    }, 800);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (JPG, PNG, or WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setUserPhoto(reader.result);
      toast.success("Photo loaded privately in your browser!");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleDownload = () => {
    if (aiImageUrl && !showBefore) {
      const a = document.createElement("a");
      a.href = aiImageUrl;
      a.download = `telluric-gaia-vton-${product?.id || "look"}.png`;
      a.click();
      return;
    }
    if (!canvasRef.current) return;
    try {
      const a = document.createElement("a");
      a.href = canvasRef.current.toDataURL("image/png");
      a.download = `telluric-gaia-vton-${product?.id || "look"}.png`;
      a.click();
      toast.success("Look saved as PNG!");
    } catch {
      toast.error("Could not export image.");
    }
  };

  const handleGenerateAI = async () => {
    if (!product) return;
    if (vtonBackend === "browser") {
      setApiKeyDraft(geminiApiKey);
      setEndpointDraft(openTryOnEndpoint);
      setTokenDraft(openTryOnToken);
      setPanelTab("settings");
      toast.info("Select OpenTryOn / IDM-VTON Endpoint or Gemini API Key for neural diffusion VTON.");
      return;
    }
    setAiLoading(true);
    try {
      const personDataUrl =
        sourceMode === "user" && userPhotoUrl
          ? userPhotoUrl
          : await urlToDataUrl(activeModel.image);
      const outUrl =
        vtonBackend === "opentryon"
          ? await generateCustomVtonTryOn({
              endpointUrl: openTryOnEndpoint,
              apiToken: openTryOnToken,
              personDataUrl,
              product,
              selectedSize,
              colorName: selectedColor,
            })
          : await generateGeminiTryOn({
              apiKey: geminiApiKey,
              personDataUrl,
              product,
              selectedSize,
              colorName: selectedColor,
            });
      setAiImageUrl(outUrl);
      setShowBefore(false);
      toast.success("Neural VTON try-on generated!");
    } catch (err) {
      toast.error(err.message || "VTON generation failed. Keeping instant Studio Canvas.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddToCart = () => {
    if (!product) return;
    addItem(product, selectedSize, selectedColor, 1);
    toast.success(`${product.name} (${selectedSize}) added to cart`);
  };

  const { fitBadge } = computeFitMetrics(
    selectedSize,
    sourceMode === "user" ? "M" : activeModel.label
  );

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#25282F] text-slate-100 shadow-2xl ${
        embedded ? "w-full" : "h-full"
      }`}
      data-testid="tryon-studio-panel"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileUpload}
        data-testid="tryon-file-input"
      />

      {/* TOP HEADER BAR */}
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {!embedded && onClose && (
            <button
              onClick={onClose}
              aria-label="Collapse Try-On Panel"
              data-testid="tryon-close-btn"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/15"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {product?.name || "Telluric-Gaia VTON Studio"}
            </p>
            <p className="truncate text-[10px] text-slate-400">
              {fitBadge} · {selectedSize} · {selectedColor}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => setShowPoseOverlay((v) => !v)}
            title="Stage 1: Toggle Pose Keypoints & Segmentation"
            data-testid="tryon-pose-btn"
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs transition ${
              showPoseOverlay
                ? "border-[#00F2FE] bg-[#00F2FE]/20 text-[#00F2FE]"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Scan className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setShowBefore((v) => !v)}
            title="Compare Before / After"
            data-testid="tryon-compare-btn"
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs transition ${
              showBefore
                ? "border-[#A8C7FA] bg-[#A8C7FA]/20 text-[#A8C7FA]"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setPanelTab((t) => (t === "adjust" ? null : "adjust"))}
            title="Adjust Fit"
            data-testid="tryon-adjust-btn"
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs transition ${
              panelTab === "adjust"
                ? "border-[#A8C7FA] bg-[#A8C7FA]/20 text-[#A8C7FA]"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              setApiKeyDraft(geminiApiKey);
              setEndpointDraft(openTryOnEndpoint);
              setTokenDraft(openTryOnToken);
              setPanelTab((t) => (t === "settings" ? null : "settings"));
            }}
            title="VTON Engine Settings (OpenTryOn / IDM-VTON / Gemini)"
            data-testid="tryon-settings-btn"
            className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs transition ${
              panelTab === "settings"
                ? "border-[#A8C7FA] bg-[#A8C7FA]/20 text-[#A8C7FA]"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleDownload}
            title="Download Look PNG"
            data-testid="tryon-download-btn"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* SCROLLABLE STUDIO BODY */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <div
          className={`relative mx-auto flex w-full items-center justify-center overflow-hidden rounded-2xl bg-[#25282F] ${
            embedded ? "aspect-[2/3] max-h-[500px]" : "aspect-[2/3] max-h-[385px]"
          }`}
        >
          {cameraOpen ? (
            <div className="relative h-full w-full overflow-hidden rounded-2xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />
              {countdown > 0 && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#A8C7FA] text-4xl font-bold text-[#0F172A]">
                    {countdown}
                  </span>
                </div>
              )}
              <div className="absolute inset-x-4 bottom-4 flex items-center justify-center gap-3">
                <button
                  onClick={capturePhoto}
                  disabled={countdown > 0}
                  className="flex items-center gap-2 rounded-full bg-[#A8C7FA] px-5 py-2.5 text-xs font-bold text-[#0F172A] shadow-lg"
                >
                  <Camera className="h-4 w-4" /> Take Photo (3s)
                </button>
                <button
                  onClick={stopCamera}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <canvas
                ref={canvasRef}
                className={`h-full w-full object-contain transition-opacity duration-200 ${
                  aiImageUrl && !showBefore ? "hidden" : "block"
                }`}
                data-testid="tryon-canvas"
              />

              {aiImageUrl && !showBefore && (
                <img
                  src={aiImageUrl}
                  alt="Neural VTON Virtual Try-On"
                  className="h-full w-full object-contain"
                  data-testid="tryon-ai-image"
                />
              )}

              {(imageLoading || aiLoading) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#25282F]/80 backdrop-blur-sm">
                  <Loader2 className="h-7 w-7 animate-spin text-[#A8C7FA]" />
                  <span className="text-xs font-medium text-slate-200">
                    {aiLoading ? "Running Neural VTON…" : "Loading Studio Model…"}
                  </span>
                </div>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={shimmerKey}
                  initial={{ x: "-100%", opacity: 0.45 }}
                  animate={{ x: "140%", opacity: 0 }}
                  transition={{ duration: 0.65, ease: "easeOut" }}
                  className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-[#A8C7FA]/25 to-transparent"
                />
              </AnimatePresence>

              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5">
                {showBefore && (
                  <span className="rounded-full bg-black/75 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur">
                    Original
                  </span>
                )}
                {aiImageUrl && !showBefore && (
                  <span className="pointer-events-auto flex items-center gap-1 rounded-full bg-[#A8C7FA] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#0F172A]">
                    <Sparkles className="h-3 w-3" /> {vtonBackend === "opentryon" ? "OpenTryOn" : "AI HD"}
                    <button
                      onClick={() => setAiImageUrl(null)}
                      className="ml-1 rounded-full hover:bg-black/15"
                      title="Back to Studio Canvas"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>

              {sourceMode === "user" && userPhotoUrl && (
                <button
                  onClick={clearUserPhoto}
                  title="Remove uploaded photo"
                  className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-slate-300 hover:bg-red-500/80 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>

        {/* ADJUST FIT / VTON ENGINE SETTINGS */}
        <AnimatePresence>
          {panelTab === "adjust" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#1B1E24] p-3.5"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                  Adjust Garment Fit
                </span>
                <button
                  onClick={resetAdjustments}
                  className="flex items-center gap-1 text-[10px] text-[#A8C7FA] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px] text-slate-400">
                <label className="space-y-1">
                  <span>Scale ({Math.round(adjustments.scale * 100)}%)</span>
                  <input
                    type="range"
                    min="0.8"
                    max="1.25"
                    step="0.01"
                    value={adjustments.scale}
                    onChange={(e) => setAdjustments((a) => ({ ...a, scale: Number(e.target.value) }))}
                    className="w-full accent-[#A8C7FA]"
                  />
                </label>
                <label className="space-y-1">
                  <span>Width ({Math.round(adjustments.widthScale * 100)}%)</span>
                  <input
                    type="range"
                    min="0.82"
                    max="1.22"
                    step="0.01"
                    value={adjustments.widthScale}
                    onChange={(e) => setAdjustments((a) => ({ ...a, widthScale: Number(e.target.value) }))}
                    className="w-full accent-[#A8C7FA]"
                  />
                </label>
                <label className="space-y-1">
                  <span>Vertical ({adjustments.offsetY}px)</span>
                  <input
                    type="range"
                    min="-45"
                    max="45"
                    step="1"
                    value={adjustments.offsetY}
                    onChange={(e) => setAdjustments((a) => ({ ...a, offsetY: Number(e.target.value) }))}
                    className="w-full accent-[#A8C7FA]"
                  />
                </label>
                <label className="space-y-1">
                  <span>Horizontal ({adjustments.offsetX}px)</span>
                  <input
                    type="range"
                    min="-40"
                    max="40"
                    step="1"
                    value={adjustments.offsetX}
                    onChange={(e) => setAdjustments((a) => ({ ...a, offsetX: Number(e.target.value) }))}
                    className="w-full accent-[#A8C7FA]"
                  />
                </label>
              </div>
            </motion.div>
          )}

          {panelTab === "settings" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#1B1E24] p-3.5"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A8C7FA]">
                  Stage 3 · VTON Engine
                </span>
                <button onClick={() => setPanelTab(null)} className="text-slate-400 hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mb-2.5 grid grid-cols-3 gap-1">
                {[
                  ["browser", "Browser"],
                  ["opentryon", "OpenTryOn"],
                  ["gemini", "Gemini HD"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setVtonBackend(id)}
                    className={`rounded-lg px-2 py-1.5 text-[10px] font-bold transition ${
                      vtonBackend === id
                        ? "bg-[#A8C7FA] text-[#0F172A]"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {vtonBackend === "browser" && (
                <p className="text-[10.5px] leading-relaxed text-slate-400">
                  Instant client-side fitting runs locally with zero setup. Choose <strong>OpenTryOn</strong> to connect your self-hosted IDM-VTON / FASHN / CatVTON server, or <strong>Gemini HD</strong> for API try-on.
                </p>
              )}

              {vtonBackend === "opentryon" && (
                <div className="space-y-2">
                  <p className="text-[10px] text-slate-400">
                    Connect a self-hosted <code>tryonlabs/opentryon</code>, <code>ComfyUI-IDM-VTON</code>, or <code>FASHN</code> REST endpoint:
                  </p>
                  <input
                    type="text"
                    value={endpointDraft}
                    onChange={(e) => setEndpointDraft(e.target.value)}
                    placeholder="http://localhost:8000/tryon"
                    className="w-full rounded-lg border border-white/15 bg-[#121418] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#A8C7FA]"
                  />
                  <input
                    type="password"
                    value={tokenDraft}
                    onChange={(e) => setTokenDraft(e.target.value)}
                    placeholder="Optional Bearer token"
                    className="w-full rounded-lg border border-white/15 bg-[#121418] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#A8C7FA]"
                  />
                  <button
                    onClick={() => {
                      saveOpenTryOnConfig(endpointDraft, tokenDraft);
                      setPanelTab(null);
                      toast.success("OpenTryOn endpoint saved locally");
                    }}
                    className="w-full rounded-lg bg-[#A8C7FA] py-1.5 text-xs font-bold text-[#0F172A]"
                  >
                    Save Endpoint
                  </button>
                </div>
              )}

              {vtonBackend === "gemini" && (
                <div className="space-y-2">
                  <p className="text-[10px] text-slate-400">
                    Stored only in your browser&apos;s local storage to invoke <code>gemini-2.5-flash-image</code>.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                      placeholder="AIza..."
                      className="flex-1 rounded-lg border border-white/15 bg-[#121418] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#A8C7FA]"
                    />
                    <button
                      onClick={() => {
                        saveGeminiApiKey(apiKeyDraft);
                        setPanelTab(null);
                        toast.success(
                          apiKeyDraft.trim() ? "Gemini API key saved locally" : "API key cleared"
                        );
                      }}
                      className="rounded-lg bg-[#A8C7FA] px-3 py-1.5 text-xs font-bold text-[#0F172A]"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* PRIMARY "Try on you" PILL CTA */}
        <div className="mt-3 flex items-center gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            data-testid="tryon-upload-cta"
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#A8C7FA] px-5 py-3 text-sm font-semibold text-[#0F172A] shadow-md transition hover:bg-[#BFD6FC]"
          >
            <Camera className="h-4 w-4" />
            <span>Try on you</span>
          </button>
          <button
            onClick={openCamera}
            title="Use live camera"
            data-testid="tryon-webcam-btn"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-slate-100 transition hover:bg-white/20"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 px-2 text-center text-[10.5px] leading-snug text-slate-400">
          Only upload a photo of yourself.{" "}
          <button onClick={() => setShowPolicyModal(true)} className="underline hover:text-slate-200">
            Privacy &amp; VTON policy
          </button>{" "}
          applies. Browser fitting runs locally; AI outputs may include mistakes.{" "}
          <button onClick={() => setShowPolicyModal(true)} className="underline hover:text-slate-200">
            Learn more.
          </button>
        </p>

        {/* BOTTOM CIRCULAR AVATAR SELECTOR */}
        <div
          className="mt-3.5 flex items-start justify-start gap-2.5 overflow-x-auto px-2 py-2"
          data-testid="tryon-avatar-carousel"
        >
          <button
            onClick={() => {
              if (userPhotoUrl) {
                setSourceMode("user");
                setAiImageUrl(null);
              } else {
                fileInputRef.current?.click();
              }
            }}
            data-testid="avatar-try-on-you"
            className="flex shrink-0 flex-col items-center gap-1.5"
          >
            <div
              className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-full transition-all ${
                sourceMode === "user"
                  ? "bg-[#364C74] ring-2 ring-[#A8C7FA] ring-offset-2 ring-offset-[#25282F]"
                  : "bg-[#364C74] ring-2 ring-[#A8C7FA]/75 hover:ring-[#A8C7FA]"
              }`}
            >
              {userPhotoUrl ? (
                <img
                  src={userPhotoUrl}
                  alt="Your uploaded photo"
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <Camera className="h-7 w-7 text-white" />
              )}
            </div>
            <span className="text-[11px] font-medium text-white">Try on you</span>
          </button>

          {orderedModels.map((m) => {
            const active = sourceMode === "model" && selectedModelId === m.id;
            return (
              <button
                key={m.id}
                onClick={() => selectModel(m.id)}
                data-testid={`avatar-model-${m.id}`}
                title={`${m.name} · ${m.gender} ${m.label} (${m.height})`}
                className="flex shrink-0 flex-col items-center gap-1.5"
              >
                <div
                  className={`mt-1 flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white/95 transition-all ${
                    active
                      ? "ring-2 ring-[#A8C7FA] ring-offset-2 ring-offset-[#25282F]"
                      : "opacity-85 ring-1 ring-white/20 hover:opacity-100"
                  }`}
                >
                  <img
                    src={m.image}
                    alt={`${m.gender} ${m.label}`}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <span className={`text-[11px] font-medium ${active ? "text-[#A8C7FA]" : "text-slate-300"}`}>
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* GARMENT CONTROLS */}
        {product && (
          <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-[#1B1E24] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(product.sizes || ["XS", "S", "M", "L", "XL"]).map((sz) => (
                  <button
                    key={sz}
                    onClick={() => setSelectedSize(sz)}
                    data-testid={`tryon-size-${sz}`}
                    className={`h-7 min-w-7 rounded-md px-2 text-[10px] font-bold transition ${
                      selectedSize === sz
                        ? "bg-[#A8C7FA] text-[#0F172A]"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {TRYON_SWATCHES.map((sw) => {
                  const active = selectedColor === sw.name;
                  return (
                    <button
                      key={sw.name}
                      onClick={() => {
                        setSelectedColor(sw.name);
                        setAiImageUrl(null);
                      }}
                      title={sw.name}
                      data-testid={`tryon-color-${sw.name.toLowerCase().replace(/\s+/g, "-")}`}
                      className={`h-5 w-5 rounded-full border transition ${
                        active
                          ? "scale-110 border-[#A8C7FA] ring-2 ring-[#A8C7FA]/50"
                          : "border-white/25 hover:scale-105"
                      }`}
                      style={{ backgroundColor: sw.base }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleAddToCart}
                data-testid="tryon-panel-add-cart"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#00F2FE] py-2.5 text-xs font-bold uppercase tracking-wider text-[#07080C] transition hover:opacity-90"
              >
                <ShoppingBag className="h-3.5 w-3.5" /> Add · ${product.price.toFixed(0)}
              </button>
              <button
                onClick={handleGenerateAI}
                disabled={aiLoading}
                data-testid="tryon-ai-hd-btn"
                title="Run Stage 3 VTON Engine (OpenTryOn / IDM-VTON / Gemini HD)"
                className="flex items-center gap-1.5 rounded-full border border-[#A8C7FA]/40 bg-[#A8C7FA]/10 px-3.5 py-2.5 text-[11px] font-semibold text-[#A8C7FA] transition hover:bg-[#A8C7FA]/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{vtonBackend === "opentryon" ? "VTON" : "AI HD"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {showPolicyModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowPolicyModal(false)}
        >
          <div
            className="max-w-md rounded-2xl border border-white/15 bg-[#1B1E24] p-6 text-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                Privacy &amp; Virtual Try-On Policy
              </h3>
              <button onClick={() => setShowPolicyModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
              <li>• Only upload a photo of yourself (or someone who gave explicit permission).</li>
              <li>• <strong>Instant Browser VTON</strong> runs 100% locally — your photo never leaves your device.</li>
              <li>• <strong>Self-Hosted OpenTryOn / IDM-VTON / FASHN</strong> sends photos directly to the endpoint URL you configure.</li>
              <li>• <strong>Gemini AI HD</strong> uses your own personal API key stored locally in your browser.</li>
            </ul>
            <button
              onClick={() => setShowPolicyModal(false)}
              className="mt-5 w-full rounded-full bg-[#A8C7FA] py-2 text-xs font-bold text-[#0F172A]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
