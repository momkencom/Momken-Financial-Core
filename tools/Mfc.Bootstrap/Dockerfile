FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY apps/api/Mfc.Api/Mfc.Api.csproj apps/api/Mfc.Api/
COPY tools/Mfc.Bootstrap/Mfc.Bootstrap.csproj tools/Mfc.Bootstrap/
RUN dotnet restore tools/Mfc.Bootstrap/Mfc.Bootstrap.csproj
COPY . .
RUN dotnet publish tools/Mfc.Bootstrap/Mfc.Bootstrap.csproj -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app/publish .
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
ENTRYPOINT ["dotnet", "Mfc.Bootstrap.dll"]
