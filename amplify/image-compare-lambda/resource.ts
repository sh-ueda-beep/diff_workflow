import { Stack, Duration } from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigatewayv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as apigatewayv2Authorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { IUserPool, IUserPoolClient } from 'aws-cdk-lib/aws-cognito';
import * as path from 'path';
import { fileURLToPath } from 'url';

// 画像比較Lambda + API Gatewayリソースを作成する関数
export function createImageCompareLambda(
  stack: Stack,
  userPool: IUserPool,
  userPoolClient: IUserPoolClient
) {
  // Docker Lambda関数（ARM64、sharpのネイティブバイナリ対応）
  const imageCompareFn = new lambda.DockerImageFunction(stack, 'ImageCompareFn', {
    code: lambda.DockerImageCode.fromImageAsset(
      path.dirname(fileURLToPath(import.meta.url)),
      { platform: Platform.LINUX_ARM64 }
    ),
    architecture: lambda.Architecture.ARM_64,
    memorySize: 1024,
    timeout: Duration.minutes(5),
    description: '画像ピクセル比較 + Bedrock AI分析',
  });

  // Bedrock InvokeModel 権限
  imageCompareFn.addToRolePolicy(
    new iam.PolicyStatement({
      actions: [
        'bedrock:InvokeModel',
        'bedrock:InvokeModelWithResponseStream',
      ],
      resources: [
        'arn:aws:bedrock:*::foundation-model/*',
        'arn:aws:bedrock:*:*:inference-profile/*',
      ],
    })
  );

  // HTTP API (API Gateway V2) + Cognito JWT認証
  const jwtAuthorizer = new apigatewayv2Authorizers.HttpJwtAuthorizer(
    'CognitoAuthorizer',
    `https://cognito-idp.${stack.region}.amazonaws.com/${userPool.userPoolId}`,
    {
      jwtAudience: [userPoolClient.userPoolClientId],
    }
  );

  const httpApi = new apigatewayv2.HttpApi(stack, 'ImageCompareApi', {
    apiName: 'image-compare-api',
    corsPreflight: {
      allowOrigins: ['*'],
      allowMethods: [apigatewayv2.CorsHttpMethod.POST, apigatewayv2.CorsHttpMethod.OPTIONS],
      allowHeaders: ['Content-Type', 'Authorization'],
    },
  });

  httpApi.addRoutes({
    path: '/compare-images',
    methods: [apigatewayv2.HttpMethod.POST],
    integration: new apigatewayv2Integrations.HttpLambdaIntegration(
      'ImageCompareIntegration',
      imageCompareFn
    ),
    authorizer: jwtAuthorizer,
  });

  return { httpApi, imageCompareFn };
}
