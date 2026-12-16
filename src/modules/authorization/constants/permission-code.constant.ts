/** 系统动态权限编码常量，键名使用大写下划线，值与权限注册表编码一致。 */
export const PermissionCode = {
  AUDIT_READ: 'system.audit.read',
  USER_READ: 'system.user.read',
  ARTICLE_CATEGORY_READ: 'article.category.read',
  ARTICLE_CATEGORY_CREATE: 'article.category.create',
  ARTICLE_CATEGORY_UPDATE: 'article.category.update',
  ARTICLE_CATEGORY_DELETE: 'article.category.delete',
  ARTICLE_READ: 'article.read',
  ARTICLE_EDIT: 'article.edit',
  ARTICLE_PUBLISH: 'article.publish',
  ARTICLE_STATUS: 'article.status',
  USER_UPDATE: 'system.user.update',
  ASSET_FOLDER_READ: 'asset.folder.read',
  ASSET_FOLDER_ALL: 'asset.folder.all',
  ASSET_FOLDER_CREATE: 'asset.folder.create',
  ASSET_FOLDER_UPDATE: 'asset.folder.update',
  ASSET_FOLDER_DELETE: 'asset.folder.delete',
  ASSET_IMAGE_READ: 'asset.image.read',
  ASSET_IMAGE_UPLOAD: 'asset.image.upload',
  ASSET_IMAGE_UPDATE: 'asset.image.update',
  ASSET_IMAGE_DELETE: 'asset.image.delete',
  ASSET_IMAGE_MOVE: 'asset.image.move'
} as const;
