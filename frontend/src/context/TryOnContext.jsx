import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { STUDIO_MODELS, INITIAL_PRODUCTS } from "../data/mockData";
import { api } from "../lib/api";

const TryOnContext = createContext(null);

const KEY_USER_PHOTO = "tg_tryon_user_photo_v1";
const KEY_GEMINI_API = "tg_tryon_gemini_key_v1";
const KEY_VTON_BACKEND = "tg_vton_backend_v1";
const KEY_OPENTRYON_URL = "tg_opentryon_url_v1";
const KEY_OPENTRYON_TOKEN = "tg_opentryon_token_v1";

export const TryOnProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [allProducts, setAllProducts] = useState(INITIAL_PRODUCTS);
  const [activeProduct, setActiveProduct] = useState(INITIAL_PRODUCTS[0]);
  const [selectedSize, setSelectedSize] = useState("M");
  const [selectedColor, setSelectedColor] = useState(
    INITIAL_PRODUCTS[0]?.color_palette || "Obsidian Black"
  );
  const [selectedModelId, setSelectedModelId] = useState("woman-m");
  const [sourceMode, setSourceMode] = useState("model"); // "model" | "user"
  const [userPhotoUrl, setUserPhotoUrlState] = useState(() => {
    try {
      return localStorage.getItem(KEY_USER_PHOTO) || null;
    } catch {
      return null;
    }
  });
  const [userLandmarks, setUserLandmarks] = useState(null);
  const [adjustments, setAdjustments] = useState({
    scale: 1,
    widthScale: 1,
    offsetX: 0,
    offsetY: 0,
    opacity: 1.0,
  });
  const [vtonBackend, setVtonBackendState] = useState(() => {
    try {
      return localStorage.getItem(KEY_VTON_BACKEND) || "browser";
    } catch {
      return "browser";
    }
  });
  const [openTryOnEndpoint, setOpenTryOnEndpointState] = useState(() => {
    try {
      return localStorage.getItem(KEY_OPENTRYON_URL) || "http://localhost:8000/tryon";
    } catch {
      return "http://localhost:8000/tryon";
    }
  });
  const [openTryOnToken, setOpenTryOnTokenState] = useState(() => {
    try {
      return localStorage.getItem(KEY_OPENTRYON_TOKEN) || "";
    } catch {
      return "";
    }
  });
  const [geminiApiKey, setGeminiApiKey] = useState(() => {
    try {
      return localStorage.getItem(KEY_GEMINI_API) || "";
    } catch {
      return "";
    }
  });
  const [showPoseOverlay, setShowPoseOverlay] = useState(false);
  const [aiImageUrl, setAiImageUrl] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showBefore, setShowBefore] = useState(false);

  useEffect(() => {
    api
      .get("/products")
      .then((r) => {
        if (Array.isArray(r.data) && r.data.length > 0) {
          setAllProducts(r.data);
        }
      })
      .catch(() => {});
  }, []);

  const pickMatchingModel = useCallback((product, currentId) => {
    if (!product) return currentId;
    const isMen = product.gender === "Men";
    const cur = STUDIO_MODELS.find((m) => m.id === currentId);
    if (isMen && cur?.gender !== "Men") return "man-m";
    if (!isMen && product.gender === "Women" && cur?.gender !== "Women") return "woman-m";
    return currentId;
  }, []);

  const selectProduct = useCallback(
    (product, sizeOverride) => {
      if (!product) return;
      setActiveProduct(product);
      setSelectedColor(product.color_palette || "Obsidian Black");
      if (sizeOverride) {
        setSelectedSize(sizeOverride);
      } else if (product.sizes && !product.sizes.includes(selectedSize)) {
        setSelectedSize(product.sizes.includes("M") ? "M" : product.sizes[0]);
      }
      setAiImageUrl(null);
      setShowBefore(false);
      if (sourceMode === "model") {
        setSelectedModelId((prev) => pickMatchingModel(product, prev));
      }
    },
    [pickMatchingModel, selectedSize, sourceMode]
  );

  const openTryOn = useCallback(
    (product = null, sizeOverride = null) => {
      if (product) selectProduct(product, sizeOverride);
      setIsOpen(true);
    },
    [selectProduct]
  );

  const closeTryOn = useCallback(() => setIsOpen(false), []);

  const setUserPhoto = useCallback((dataUrl) => {
    setUserPhotoUrlState(dataUrl);
    setSourceMode("user");
    setAiImageUrl(null);
    setShowBefore(false);
    try {
      if (dataUrl && dataUrl.length < 4_500_000) {
        localStorage.setItem(KEY_USER_PHOTO, dataUrl);
      }
    } catch {}
  }, []);

  const clearUserPhoto = useCallback(() => {
    setUserPhotoUrlState(null);
    setUserLandmarks(null);
    setSourceMode("model");
    setAiImageUrl(null);
    try {
      localStorage.removeItem(KEY_USER_PHOTO);
    } catch {}
  }, []);

  const selectModel = useCallback((modelId) => {
    setSelectedModelId(modelId);
    setSourceMode("model");
    setAiImageUrl(null);
    setShowBefore(false);
  }, []);

  const resetAdjustments = useCallback(() => {
    setAdjustments({
      scale: 1,
      widthScale: 1,
      offsetX: 0,
      offsetY: 0,
      opacity: 1.0,
    });
  }, []);

  const setVtonBackend = useCallback((backend) => {
    setVtonBackendState(backend);
    try {
      localStorage.setItem(KEY_VTON_BACKEND, backend);
    } catch {}
  }, []);

  const saveOpenTryOnConfig = useCallback((url, token = "") => {
    const cleanUrl = (url || "").trim();
    const cleanTok = (token || "").trim();
    setOpenTryOnEndpointState(cleanUrl);
    setOpenTryOnTokenState(cleanTok);
    try {
      localStorage.setItem(KEY_OPENTRYON_URL, cleanUrl);
      if (cleanTok) localStorage.setItem(KEY_OPENTRYON_TOKEN, cleanTok);
      else localStorage.removeItem(KEY_OPENTRYON_TOKEN);
    } catch {}
  }, []);

  const saveGeminiApiKey = useCallback((key) => {
    const clean = (key || "").trim();
    setGeminiApiKey(clean);
    try {
      if (clean) localStorage.setItem(KEY_GEMINI_API, clean);
      else localStorage.removeItem(KEY_GEMINI_API);
    } catch {}
  }, []);

  const activeModel =
    STUDIO_MODELS.find((m) => m.id === selectedModelId) || STUDIO_MODELS[1];

  return (
    <TryOnContext.Provider
      value={{
        isOpen,
        openTryOn,
        closeTryOn,
        allProducts,
        activeProduct,
        selectProduct,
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
      }}
    >
      {children}
    </TryOnContext.Provider>
  );
};

export const useTryOn = () => {
  const ctx = useContext(TryOnContext);
  if (!ctx) throw new Error("useTryOn must be used within TryOnProvider");
  return ctx;
};
