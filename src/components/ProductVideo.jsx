import { driveEmbedUrl } from '../lib/drive'

/**
 * Google Drive embed player. Renders only for a well-formed Drive file id
 * from the config, so a junk value in the database can never become an
 * arbitrary iframe URL. Lazy: the player loads only when scrolled to.
 */
export default function ProductVideo({ fileId, title = '' }) {
  const src = driveEmbedUrl(fileId)
  if (!src) return null
  return (
    <div className="product-video">
      <iframe
        src={src}
        title={title || 'فيديو المنتج'}
        loading="lazy"
        allowFullScreen
        allow="autoplay; encrypted-media"
        referrerPolicy="no-referrer"
      />
    </div>
  )
}
