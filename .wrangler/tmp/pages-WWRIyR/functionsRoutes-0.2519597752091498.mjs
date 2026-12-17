import { onRequest as __api___path___js_onRequest } from "D:\\Projects\\Flutter_Projects\\RyuBreedAdmin_Worker\\admin-dashboard\\functions\\api\\[[path]].js"
import { onRequest as __auth___path___js_onRequest } from "D:\\Projects\\Flutter_Projects\\RyuBreedAdmin_Worker\\admin-dashboard\\functions\\auth\\[[path]].js"
import { onRequest as __public___path___js_onRequest } from "D:\\Projects\\Flutter_Projects\\RyuBreedAdmin_Worker\\admin-dashboard\\functions\\public\\[[path]].js"
import { onRequest as __health_js_onRequest } from "D:\\Projects\\Flutter_Projects\\RyuBreedAdmin_Worker\\admin-dashboard\\functions\\health.js"

export const routes = [
    {
      routePath: "/api/:path*",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api___path___js_onRequest],
    },
  {
      routePath: "/auth/:path*",
      mountPath: "/auth",
      method: "",
      middlewares: [],
      modules: [__auth___path___js_onRequest],
    },
  {
      routePath: "/public/:path*",
      mountPath: "/public",
      method: "",
      middlewares: [],
      modules: [__public___path___js_onRequest],
    },
  {
      routePath: "/health",
      mountPath: "/",
      method: "",
      middlewares: [],
      modules: [__health_js_onRequest],
    },
  ]