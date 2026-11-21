/*
 * Minimal AL_EXT_* / AL_SOFT_* header.
 *
 * Emscripten's bundled OpenAL implementation (src/lib/libopenal.js) ships only
 * AL/al.h and AL/alc.h -- neither the extension header nor the extensions
 * themselves. re3's OpenAL backend includes <AL/alext.h> from channel.h and
 * sampman_oal.cpp, but the only token it actually takes from it is the
 * AL_SOFT_loop_points pair, and that is used purely as a probe:
 *
 *     const char *ext = alGetString(AL_EXTENSIONS);
 *     ASSERT(strstr(ext, "AL_SOFT_loop_points") != NULL);
 *     if (strstr(ext, "AL_SOFT_loop_points") == NULL) { ...fallback... }
 *
 * so only the constant and the extension-name string need to exist for the
 * compiler. Everything else the backend uses (the EFX surface) lives in
 * efx.h, which sits next to this file. Nothing here is exercised at runtime
 * in the WASM build.
 */
#ifndef AL_ALEXT_H
#define AL_ALEXT_H

#include <AL/al.h>
#include <AL/alc.h>

#ifdef __cplusplus
extern "C" {
#endif

/* AL_SOFT_loop_points */
#ifndef AL_SOFT_loop_points
#define AL_SOFT_loop_points                     "AL_SOFT_loop_points"
#endif
#ifndef AL_LOOP_POINTS_SOFT
#define AL_LOOP_POINTS_SOFT                     0x2015
#endif

/* Common extension-name strings referenced elsewhere in re3's backend; these
 * are only ever passed to alIsExtensionPresent()/strstr(), never used as
 * indices, so plain strings are sufficient. */
#ifndef AL_EXT_OFFSET
#define AL_EXT_OFFSET                           "AL_EXT_OFFSET"
#endif
#ifndef AL_EXT_LINEAR_DISTANCE
#define AL_EXT_LINEAR_DISTANCE                  "AL_EXT_LINEAR_DISTANCE"
#endif
#ifndef AL_EXT_EXPONENT_DISTANCE
#define AL_EXT_EXPONENT_DISTANCE                "AL_EXT_EXPONENT_DISTANCE"
#endif
#ifndef AL_EXT_float32
#define AL_EXT_float32                          "AL_EXT_float32"
#endif
#ifndef ALC_EXT_CAPTURE
#define ALC_EXT_CAPTURE                         "ALC_EXT_CAPTURE"
#endif

#ifdef __cplusplus
}
#endif

#endif /* AL_ALEXT_H */
